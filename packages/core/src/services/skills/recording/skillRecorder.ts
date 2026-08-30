/**
 * Records "what the user did" while they narrate, so an assistant can draft a skill from it.
 *
 * Pure rules plus a small state machine behind ports: the host supplies the focused window, a
 * window screenshot and a timer. Everything is held in memory only. Nothing is written to disk, so
 * "delete the raw capture" is `discard()` / dropping the snapshot after the draft is made.
 */

export const RECORDING_LIMITS = {
  /** Milliseconds between screenshots while the same window stays in front. */
  frameIntervalMs: 4000,
  /** Poll rate of the focused window. */
  pollMs: 1000,
  maxFrames: 30,
  maxEvents: 300,
  maxNarrations: 60,
  maxNarrationChars: 600,
  maxTitleChars: 120,
  /** A frame larger than this (as a data URL) is skipped, not truncated. */
  maxFrameChars: 1_800_000,
  /** The recording ends by itself after this long. */
  maxDurationMs: 15 * 60 * 1000,
} as const;

export interface RecorderWindow {
  windowId: string;
  appName: string;
  appId: string;
  title: string;
}

export interface RecorderCapturePort {
  /** The window that has focus right now, or null (nothing focused, helper unavailable). */
  focusedWindow(): Promise<RecorderWindow | null>;
  /** A PNG data URL of one window. */
  captureWindow(windowId: string): Promise<string>;
}

export interface RecorderTimers {
  now(): number;
  every(ms: number, run: () => void): () => void;
}

export interface RecorderDeps {
  capture: RecorderCapturePort;
  timers: RecorderTimers;
  /** True for an app the user blocked or that is protected (password managers, settings, FlexCrew). */
  isBlockedApp(target: { appName: string; appId: string }): boolean;
  newId(): string;
}

export type SkipReason = 'blocked-app' | 'sensitive-window';

export type TimelineEvent =
  | { kind: 'app'; t: number; appName: string; title: string; frameId?: string }
  | { kind: 'narration'; t: number; text: string }
  | { kind: 'skipped'; t: number; reason: SkipReason };

export interface TimelineFrame {
  id: string;
  t: number;
  appName: string;
  title: string;
  dataUrl: string;
}

export interface RecordingTimeline {
  durationMs: number;
  events: TimelineEvent[];
  frames: TimelineFrame[];
  /** A limit was reached, so the end of the task may be missing. */
  truncated: boolean;
}

export type RecorderPhase = 'idle' | 'recording' | 'stopped';

export interface RecorderState {
  phase: RecorderPhase;
  elapsedMs: number;
  frames: number;
  notes: number;
  /** Name of the app in front, or null while a protected window is. */
  currentApp: string | null;
  truncated: boolean;
}

const SENSITIVE_TITLE = /\b(passwords?|passcode|passphrase|pin code|sign[ -]?in|sign[ -]?up|log[ -]?in|log[ -]?on|authenticat\w*|2fa|mfa|two[- ]factor|verification|verify your|one[- ]time|otp|security code|credit card|debit card|card number|cvv|cvc|iban|routing number|account number|bank(ing)?|wallet|payment|checkout|billing|ssn|social security|tax id|secret|api[ -]?key|access token|private key|recovery (key|code)|seed phrase|keychain|credentials?)\b/i;

/** App names that are about money or credentials whatever their window says. */
const SENSITIVE_APP = /\b(wallet|bank(ing)?|authenticator|keychain|1password|bitwarden|lastpass|dashlane|keepass|ledger|metamask|coinbase|binance)\b/i;

export function isSensitiveAppName(appName: string): boolean {
  return SENSITIVE_APP.test(appName);
}

/**
 * Titles that suggest a credential or payment screen. Window titles are all the helper reports, so
 * this is a conservative screen on top of the app policy; the user is also told to avoid such pages.
 */
export function isSensitiveWindowTitle(title: string): boolean {
  return SENSITIVE_TITLE.test(title);
}

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** What the recorder does with one poll result (pure, so the rules are testable on their own). */
export function decideObservation(input: {
  previous: { windowId: string; title: string } | null;
  current: RecorderWindow;
  blocked: boolean;
  sinceLastFrameMs: number;
  frames: number;
}): { skip: SkipReason | null; changed: boolean; capture: boolean } {
  if (input.blocked) return { skip: 'blocked-app', changed: false, capture: false };
  if (isSensitiveWindowTitle(input.current.title) || isSensitiveAppName(input.current.appName)) return { skip: 'sensitive-window', changed: false, capture: false };
  const changed =
    !input.previous || input.previous.windowId !== input.current.windowId || input.previous.title !== input.current.title;
  const due = input.sinceLastFrameMs >= RECORDING_LIMITS.frameIntervalMs;
  return { skip: null, changed, capture: input.frames < RECORDING_LIMITS.maxFrames && (changed || due) };
}

/** One recording. Create a new instance per recording. */
export class SkillRecorder {
  private phase: RecorderPhase = 'idle';
  private startedAt = 0;
  private endedAt = 0;
  private events: TimelineEvent[] = [];
  private frames: TimelineFrame[] = [];
  private narrations = 0;
  private truncated = false;
  private previous: { windowId: string; title: string } | null = null;
  private lastFrameAt = -Infinity;
  private lastSkip: SkipReason | null = null;
  private currentApp: string | null = null;
  private cancelTimer: (() => void) | null = null;
  private polling = false;
  private readonly listeners = new Set<(state: RecorderState) => void>();

  constructor(private readonly deps: RecorderDeps) {}

  onChange(listener: (state: RecorderState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  state(): RecorderState {
    const end = this.phase === 'recording' ? this.deps.timers.now() : this.endedAt;
    return {
      phase: this.phase,
      elapsedMs: this.phase === 'idle' ? 0 : Math.max(0, end - this.startedAt),
      frames: this.frames.length,
      notes: this.narrations,
      currentApp: this.currentApp,
      truncated: this.truncated,
    };
  }

  start(): void {
    if (this.phase !== 'idle') throw new Error('This recording was already started.');
    this.phase = 'recording';
    this.startedAt = this.deps.timers.now();
    this.cancelTimer = this.deps.timers.every(RECORDING_LIMITS.pollMs, () => void this.poll());
    this.emit();
    void this.poll();
  }

  /** Add something the user said or typed, stamped with the time since the start. */
  narrate(text: string): boolean {
    if (this.phase !== 'recording') return false;
    const clean = clip(text, RECORDING_LIMITS.maxNarrationChars);
    if (!clean) return false;
    if (this.narrations >= RECORDING_LIMITS.maxNarrations) {
      this.truncated = true;
      this.emit();
      return false;
    }
    this.narrations += 1;
    this.push({ kind: 'narration', t: this.elapsed(), text: clean });
    this.emit();
    return true;
  }

  /** End the recording and hand back what was captured. The recorder keeps nothing after `release`. */
  stop(): RecordingTimeline {
    if (this.phase === 'recording') {
      this.endedAt = this.deps.timers.now();
      this.phase = 'stopped';
      this.cancelTimer?.();
      this.cancelTimer = null;
      this.emit();
    }
    return {
      durationMs: Math.max(0, this.endedAt - this.startedAt),
      events: [...this.events],
      frames: [...this.frames],
      truncated: this.truncated,
    };
  }

  /** Drop everything captured (screenshots included). Safe to call at any time. */
  discard(): void {
    this.cancelTimer?.();
    this.cancelTimer = null;
    this.events = [];
    this.frames = [];
    this.narrations = 0;
    this.phase = 'stopped';
    this.endedAt = this.endedAt || this.deps.timers.now();
    this.emit();
  }

  private elapsed(): number {
    return Math.max(0, this.deps.timers.now() - this.startedAt);
  }

  private push(event: TimelineEvent): void {
    if (this.events.length >= RECORDING_LIMITS.maxEvents) {
      this.truncated = true;
      return;
    }
    this.events.push(event);
  }

  private emit(): void {
    const snapshot = this.state();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // A listener must not break the recording.
      }
    }
  }

  /** One look at the focused window. Never throws; a failed look is simply a missed frame. */
  private async poll(): Promise<void> {
    if (this.phase !== 'recording' || this.polling) return;
    if (this.elapsed() >= RECORDING_LIMITS.maxDurationMs) {
      this.truncated = true;
      this.stop();
      return;
    }
    this.polling = true;
    try {
      const current = await this.deps.capture.focusedWindow();
      if (!current || this.phase !== 'recording') return;
      const now = this.deps.timers.now();
      const decision = decideObservation({
        previous: this.previous,
        current,
        blocked: this.deps.isBlockedApp({ appName: current.appName, appId: current.appId }),
        sinceLastFrameMs: now - this.lastFrameAt,
        frames: this.frames.length,
      });
      if (decision.skip) {
        // Nothing about the window is kept, only that something private was in front.
        if (this.lastSkip !== decision.skip) this.push({ kind: 'skipped', t: this.elapsed(), reason: decision.skip });
        this.lastSkip = decision.skip;
        this.previous = null;
        this.currentApp = null;
        this.emit();
        return;
      }
      this.lastSkip = null;
      let frameId: string | undefined;
      if (decision.capture) frameId = await this.takeFrame(current, now);
      if (decision.changed) {
        this.push({
          kind: 'app',
          t: this.elapsed(),
          appName: clip(current.appName, RECORDING_LIMITS.maxTitleChars),
          title: clip(current.title, RECORDING_LIMITS.maxTitleChars),
          frameId,
        });
      }
      this.previous = { windowId: current.windowId, title: current.title };
      this.currentApp = current.appName;
      this.emit();
    } catch {
      // The helper may be busy or the window gone; the next poll tries again.
    } finally {
      this.polling = false;
    }
  }

  private async takeFrame(window: RecorderWindow, now: number): Promise<string | undefined> {
    this.lastFrameAt = now;
    const dataUrl = await this.deps.capture.captureWindow(window.windowId);
    // The window may have been blocked or recording stopped while the capture ran.
    if (this.phase !== 'recording' || dataUrl.length > RECORDING_LIMITS.maxFrameChars) return undefined;
    // A page can turn into a sign-in between the poll and the picture: look again and drop the picture if it did.
    const after = await this.deps.capture.focusedWindow().catch(() => null);
    if (!after || after.windowId !== window.windowId || after.title !== window.title
      || isSensitiveWindowTitle(after.title) || isSensitiveAppName(after.appName) || this.deps.isBlockedApp({ appName: after.appName, appId: after.appId })) return undefined;
    if (this.phase !== 'recording') return undefined;
    const id = this.deps.newId();
    this.frames.push({
      id,
      t: this.elapsed(),
      appName: clip(window.appName, RECORDING_LIMITS.maxTitleChars),
      title: clip(window.title, RECORDING_LIMITS.maxTitleChars),
      dataUrl,
    });
    return id;
  }
}
