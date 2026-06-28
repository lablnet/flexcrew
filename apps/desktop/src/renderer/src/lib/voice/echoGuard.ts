/**
 * Echo protection for Cascade voice calls on speakers.
 *
 * In a Cascade call FlexCrew plays its reply through the speakers while the microphone stays
 * open. Browser echo cancellation does not reliably remove that audio (it is played through Web
 * Audio or the OS speech voice, not a WebRTC track), so the mic hears FlexCrew and the call would
 * interrupt itself and send its own words back as the user's next message.
 *
 * By default the mic simply pauses while FlexCrew speaks (`cascadeMicGate` → `paused`) and the user
 * cuts in with the Interrupt button. When the user enables "interrupt by talking", two independent
 * layers stop the echo instead:
 * 1. `EchoGuard` (audio level): while FlexCrew is audible, and briefly after, mic audio only counts as
 *    the user when it is clearly louder than the learned speaker-to-mic echo, for long enough to be
 *    speech. Quieter audio is treated as echo and never reaches speech detection.
 * 2. `SpokenEchoFilter` (text): a transcript that mostly repeats what FlexCrew just said is dropped.
 */

export interface EchoGuardOptions {
  /** How long after FlexCrew stops being audible the guard stays on (room echo, playback latency). */
  tailMs?: number;
  /** How long the user must stay clearly above the echo before it counts as interrupting. */
  confirmMs?: number;
  /** Quiet gaps shorter than this don't reset the interruption timer (gaps between syllables). */
  gapToleranceMs?: number;
  /** The interruption threshold never goes below this (levels use the boosted 0..1 meter scale). */
  minBargeInLevel?: number;
  /** How many times louder than the expected echo the mic must be to count as the user. */
  headroom?: number;
  /** Starting guess for mic level ÷ speaker level; learned while FlexCrew talks. */
  initialEchoRatio?: number;
  /** Upper bound for the learned echo ratio, so loud rooms can't make interrupting impossible. */
  maxEchoRatio?: number;
  /** The interruption threshold never goes above this, so the user never has to shout. */
  maxThreshold?: number;
  /** Mic chunks kept while confirming an interruption, so the start of the user's words isn't lost. */
  maxBufferedChunks?: number;
}

/** Result of assessing one mic chunk while the guard is on. */
export type EchoVerdict<T> =
  | { kind: 'echo' }
  | { kind: 'confirming' }
  /** The user is really speaking: `buffered` holds the chunks heard while confirming, oldest first. */
  | { kind: 'barge-in'; buffered: Array<{ chunk: T; level: number; atMs: number }> };

export class EchoGuard<T = Int16Array> {
  private readonly tailMs: number;
  private readonly confirmMs: number;
  private readonly gapToleranceMs: number;
  private readonly minBargeInLevel: number;
  private readonly headroom: number;
  private readonly maxEchoRatio: number;
  private readonly maxThreshold: number;
  private readonly maxBufferedChunks: number;

  private echoRatio: number;
  private lastAudibleAt = Number.NEGATIVE_INFINITY;
  private lastOutputLevel = 0;
  private aboveMs = 0;
  private lastAboveAt = Number.NEGATIVE_INFINITY;
  private buffered: Array<{ chunk: T; level: number; atMs: number }> = [];

  constructor(options: EchoGuardOptions = {}) {
    this.tailMs = options.tailMs ?? 700;
    this.confirmMs = options.confirmMs ?? 320;
    this.gapToleranceMs = options.gapToleranceMs ?? 150;
    this.minBargeInLevel = options.minBargeInLevel ?? 0.12;
    this.headroom = options.headroom ?? 2;
    this.echoRatio = options.initialEchoRatio ?? 0.4;
    this.maxEchoRatio = options.maxEchoRatio ?? 1.2;
    this.maxThreshold = options.maxThreshold ?? 0.6;
    this.maxBufferedChunks = options.maxBufferedChunks ?? 24;
  }

  /** Report FlexCrew's current speaker output level (0..1). Call whenever it changes. */
  noteOutput(level: number, nowMs: number): void {
    if (level > 0.01) {
      this.lastAudibleAt = nowMs;
      this.lastOutputLevel = level;
    }
  }

  /** True while FlexCrew is audible or was audible within the tail window. */
  isActive(nowMs: number): boolean {
    return nowMs - this.lastAudibleAt < this.tailMs;
  }

  /** Mic level the user must exceed right now to count as speaking over FlexCrew. */
  threshold(outputLevel: number, nowMs: number): number {
    // During the tail the speaker may be silent but the room still echoes: use the last level, fading out.
    const sinceAudible = nowMs - this.lastAudibleAt;
    const fade = outputLevel > 0.01 ? 1 : Math.max(0, 1 - sinceAudible / this.tailMs);
    const effectiveOutput = Math.max(outputLevel, this.lastOutputLevel * fade);
    const expected = effectiveOutput * this.echoRatio * this.headroom;
    return Math.min(this.maxThreshold, Math.max(this.minBargeInLevel, expected));
  }

  /**
   * Decide whether a mic chunk is echo or the user. Only meaningful while `isActive()`.
   * `chunkMs` is the chunk's duration; `outputLevel` FlexCrew's level at the same moment.
   */
  assess(chunk: T, micLevel: number, outputLevel: number, chunkMs: number, nowMs: number): EchoVerdict<T> {
    const limit = this.threshold(outputLevel, nowMs);

    if (micLevel < limit) {
      this.learnEcho(micLevel, outputLevel);
      if (nowMs - this.lastAboveAt > this.gapToleranceMs) {
        this.aboveMs = 0;
        this.buffered = [];
      }
      return { kind: 'echo' };
    }

    this.aboveMs += chunkMs;
    this.lastAboveAt = nowMs;
    this.buffered.push({ chunk, level: micLevel, atMs: nowMs });
    while (this.buffered.length > this.maxBufferedChunks) this.buffered.shift();

    if (this.aboveMs < this.confirmMs) return { kind: 'confirming' };
    const buffered = this.buffered;
    this.resetConfirmation();
    return { kind: 'barge-in', buffered };
  }

  /** Forget any half-confirmed interruption (e.g. after the user's turn starts or the call is muted). */
  resetConfirmation(): void {
    this.aboveMs = 0;
    this.lastAboveAt = Number.NEGATIVE_INFINITY;
    this.buffered = [];
  }

  /** FlexCrew was stopped on purpose (Interrupt): end the guard now so the mic listens immediately. */
  clearAudible(): void {
    this.lastAudibleAt = Number.NEGATIVE_INFINITY;
    this.lastOutputLevel = 0;
    this.resetConfirmation();
  }

  /** Current learned echo ratio (exposed for tests and diagnostics). */
  get learnedEchoRatio(): number {
    return this.echoRatio;
  }

  /**
   * Learn how loud FlexCrew's own voice is at the mic, from chunks judged to be echo. It rises quickly
   * (so a loud speaker is learned within a sentence) and falls slowly; jumps far above the current
   * estimate are ignored so the user's real speech is never learned as echo.
   */
  private learnEcho(micLevel: number, outputLevel: number): void {
    if (outputLevel < 0.03) return;
    const observed = micLevel / outputLevel;
    if (observed > this.echoRatio) {
      if (observed > this.echoRatio * 1.5) return;
      this.echoRatio = this.echoRatio * 0.7 + observed * 0.3;
    } else {
      this.echoRatio = this.echoRatio * 0.995 + observed * 0.005;
    }
    this.echoRatio = Math.min(this.maxEchoRatio, Math.max(0.05, this.echoRatio));
  }
}

/**
 * What a Cascade call does with mic audio right now:
 * - `listen`: normal speech detection (FlexCrew is silent, or the user is mid-sentence).
 * - `guard`: FlexCrew is speaking and talking over it is allowed, so `EchoGuard` filters the echo.
 * - `paused`: FlexCrew is speaking and talking over it is off, so mic audio is ignored until it
 *   finishes or the user presses Interrupt. This is the default because it can't hear itself.
 */
export type CascadeMicGate = 'listen' | 'guard' | 'paused';

export function cascadeMicGate(input: {
  /** FlexCrew is speaking, about to speak, or just finished (echo tail). */
  assistantAudible: boolean;
  /** The user's own utterance already started; never cut it off. */
  userTurnOpen: boolean;
  /** User setting: interrupt FlexCrew by talking (best with headphones). */
  interruptBySpeaking: boolean;
}): CascadeMicGate {
  if (!input.assistantAudible || input.userTurnOpen) return 'listen';
  return input.interruptBySpeaking ? 'guard' : 'paused';
}

const WORD = /[\p{L}\p{N}']+/gu;

function words(text: string): string[] {
  return (text.toLowerCase().match(WORD) ?? []).map((w) => w.replace(/'/g, ''));
}

function bigrams(tokens: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < tokens.length; i++) out.push(`${tokens[i]} ${tokens[i + 1]}`);
  return out;
}

export interface SpokenEchoFilterOptions {
  /** How long spoken sentences are remembered. */
  windowMs?: number;
  /** Share of the transcript's word pairs that must match FlexCrew's recent speech to count as echo. */
  overlap?: number;
  /** Transcripts with fewer words are never treated as echo ("yes", "stop that"). */
  minWords?: number;
}

/**
 * Text-level backstop: remembers what FlexCrew recently said out loud and flags transcripts that
 * mostly repeat it. Word pairs (not single words) are compared, and short replies are never dropped,
 * so "yes", "no" or "stop" always get through even if FlexCrew used those words.
 */
export class SpokenEchoFilter {
  private readonly windowMs: number;
  private readonly overlap: number;
  private readonly minWords: number;
  private spoken: Array<{ atMs: number; pairs: string[] }> = [];

  constructor(options: SpokenEchoFilterOptions = {}) {
    this.windowMs = options.windowMs ?? 45_000;
    this.overlap = options.overlap ?? 0.6;
    this.minWords = options.minWords ?? 3;
  }

  /** Record a sentence FlexCrew is about to say. */
  remember(sentence: string, nowMs: number): void {
    const pairs = bigrams(words(sentence));
    if (pairs.length > 0) this.spoken.push({ atMs: nowMs, pairs });
    this.prune(nowMs);
  }

  /** True when the transcript mostly repeats what FlexCrew said recently. */
  isEcho(transcript: string, nowMs: number): boolean {
    this.prune(nowMs);
    const tokens = words(transcript);
    if (tokens.length < this.minWords || this.spoken.length === 0) return false;
    const recent = new Set(this.spoken.flatMap((s) => s.pairs));
    const pairs = bigrams(tokens);
    const matched = pairs.filter((p) => recent.has(p)).length;
    return matched / pairs.length >= this.overlap;
  }

  clear(): void {
    this.spoken = [];
  }

  private prune(nowMs: number): void {
    this.spoken = this.spoken.filter((s) => nowMs - s.atMs <= this.windowMs);
  }
}
