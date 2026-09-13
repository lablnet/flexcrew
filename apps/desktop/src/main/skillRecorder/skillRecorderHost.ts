/**
 * Record a skill: the host side. One recording at a time for the whole app. The recorder itself
 * (core `services/skills/recording`) works on injected ports; this file connects it to the screen,
 * the "recording" indicator and the model, and decides when a recording may start.
 *
 * What is captured lives in memory only and is dropped as soon as the draft exists (or the
 * recording is cancelled). A skill is written to disk only by `save`, from the user's click.
 */
import {
  SkillRecorder,
  type RecorderState,
} from '@flexcrew/core/services/skills/recording/skillRecorder.js';
import { draftSkill, saveUserSkill, type DraftContentBlock } from '@flexcrew/core/services/skills/recording/skillDraft.js';
import type {
  SkillRecorderPhase,
  SkillRecorderResult as StopResult,
  SkillRecorderSave as SaveSkillResult,
  SkillRecorderStart as StartResult,
  SkillRecorderView,
} from '../../shared/types/skillRecorder.js';

export interface SkillRecorderHostDeps {
  /** A fresh recorder wired to the screen. */
  createRecorder(): SkillRecorder;
  /** Whether screen capture can work, with the reason when it cannot. */
  readiness(): Promise<{ ok: true } | { ok: false; reason: 'unavailable' | 'permission'; message: string }>;
  /** Send content blocks (text and images) to the model; text comes back. */
  ask(content: DraftContentBlock[]): Promise<string>;
  /** `~/.flexcrew/skills`. */
  userSkillsDir: string;
  /** The visible indicator. It must stay up for as long as screenshots may be taken. */
  indicator: { show(onStop: () => void): void; hide(): void };
  publish(view: SkillRecorderView): void;
  publishResult(result: StopResult): void;
}

const CANCELLED = 'The recording was cancelled.';

const IDLE: SkillRecorderView = { phase: 'idle', elapsedMs: 0, frames: 0, notes: 0, currentApp: null, truncated: false };

export class SkillRecorderHost {
  private recorder: SkillRecorder | null = null;
  private unsubscribe: (() => void) | null = null;
  private phase: SkillRecorderPhase = 'idle';
  private last: RecorderState | null = null;
  /** Counts recordings and cancellations, so a step that was waiting when the user cancelled knows it must not carry on. */
  private generation = 0;

  constructor(private readonly deps: SkillRecorderHostDeps) {}

  view(): SkillRecorderView {
    if (this.phase === 'idle' || !this.last) return { ...IDLE, phase: this.phase };
    const { elapsedMs, frames, notes, currentApp, truncated } = this.last;
    return { phase: this.phase, elapsedMs, frames, notes, currentApp, truncated };
  }

  async start(): Promise<StartResult> {
    if (this.phase !== 'idle') return { ok: false, reason: 'busy', message: 'A recording is already in progress.' };
    // Claim the slot first so two quick clicks cannot start two recordings.
    this.phase = 'recording';
    const claim = ++this.generation;
    const ready = await this.deps.readiness();
    // Cancelled (or cancelled and started again) while the readiness check ran: this start is over.
    if (claim !== this.generation) return { ok: false, reason: 'unavailable', message: 'The recording was cancelled.' };
    if (!ready.ok) {
      this.phase = 'idle';
      return ready;
    }
    const recorder = this.deps.createRecorder();
    this.recorder = recorder;
    this.unsubscribe = recorder.onChange(state => {
      this.last = state;
      // The recorder ends by itself at its time limit; finish the same way as a click on Stop.
      if (state.phase === 'stopped' && this.phase === 'recording') void this.stop();
      this.deps.publish(this.view());
    });
    recorder.start();
    this.deps.indicator.show(() => void this.stop());
    this.deps.publish(this.view());
    return { ok: true };
  }

  narrate(text: unknown): boolean {
    return this.phase === 'recording' && typeof text === 'string' && !!this.recorder?.narrate(text);
  }

  /** Cancel: everything captured is dropped and nothing is drafted. */
  cancel(): void {
    this.teardown();
    this.deps.publish(this.view());
  }

  /** End the recording and draft the skill. The result also goes to `publishResult`, so a stop from the indicator or the time limit reaches the window too. */
  async stop(): Promise<StopResult> {
    const result = await this.finish();
    // A cancelled recording has nothing to report: the window already closed it.
    if (result.ok || result.message !== CANCELLED) this.deps.publishResult(result);
    return result;
  }

  private async finish(): Promise<StopResult> {
    const recorder = this.recorder;
    if (!recorder || this.phase !== 'recording') {
      return { ok: false, message: 'There is no recording to finish.' };
    }
    this.phase = 'drafting';
    const claim = this.generation;
    const timeline = recorder.stop();
    this.deps.indicator.hide();
    this.deps.publish(this.view());
    try {
      const result = await draftSkill({ ask: this.deps.ask }, timeline);
      if (claim !== this.generation) return { ok: false, message: CANCELLED };
      if (!result.ok) return { ok: false, message: `The assistant could not write a skill from this recording: ${result.error}` };
      return { ok: true, draft: result.draft, usedImages: result.usedImages };
    } catch (error) {
      // Cancelled while the draft was being written: that is the answer, whatever the model call then did.
      if (claim !== this.generation) return { ok: false, message: CANCELLED };
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    } finally {
      // Whatever happened, the raw capture goes now (unless a cancel already did and a new recording has begun since).
      if (claim === this.generation) {
        this.teardown();
        this.deps.publish(this.view());
      }
    }
  }

  /** Save what the user reviewed. Never replaces an existing skill. */
  save(name: unknown, content: unknown): SaveSkillResult {
    if (typeof name !== 'string' || typeof content !== 'string') {
      return { saved: false, reason: 'invalid', message: 'Nothing to save.' };
    }
    return saveUserSkill(this.deps.userSkillsDir, name, content);
  }

  dispose(): void {
    this.teardown();
  }

  private teardown(): void {
    this.generation += 1;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.recorder?.discard();
    this.recorder = null;
    this.last = null;
    this.phase = 'idle';
    this.deps.indicator.hide();
  }
}

