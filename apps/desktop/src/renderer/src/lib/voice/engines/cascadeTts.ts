import type { SynthesizeSpeechOutput } from '../../../../../shared/types/voice.js';
import { ipcErrorMessage } from '../../ipcError.js';
import type { VoicePlaybackQueue } from '../pcmAudio.js';

export interface CascadeSpeechDeps {
  synthesize: (text: string) => Promise<SynthesizeSpeechOutput>;
  playback: VoicePlaybackQueue;
  /** Browser speech synthesis used when the host returns text only (system TTS); null disables it. */
  speechSynthesis: SpeechSynthesis | null;
  onSpeechStart: () => void;
  onLevel: (level: number) => void;
  /** Reported once per turn when synthesis fails (e.g. the chosen TTS backend is not configured). */
  onError: (message: string) => void;
}

/**
 * Sequential sentence-by-sentence speech output for Cascade calls.
 *
 * Sentences synthesize and play in order; `cancel()` (barge-in or call end) bumps a version so
 * every queued or in-flight sentence from the interrupted reply is dropped before it plays.
 * Owned by the Cascade engine (its lifetime is the call's), so it is a class rather than a hook.
 */
export class CascadeSpeechQueue {
  private queue: Promise<void> = Promise.resolve();
  private version = 0;
  private pending = 0;
  private errorReported = false;
  private disposed = false;

  constructor(private readonly deps: CascadeSpeechDeps) {}

  /** True while sentences are queued, synthesizing, or audio is still playing. */
  get isBusy(): boolean {
    return this.pending > 0 || this.deps.playback.isPlaying;
  }

  /** Allow a new failure report for the next assistant turn. */
  beginTurn(): void {
    this.errorReported = false;
  }

  enqueue(sentence: string): void {
    const clean = sentence.trim();
    if (!clean || this.disposed) return;
    const version = this.version;
    this.pending++;
    this.queue = this.queue.then(async () => {
      try {
        if (!this.isCurrent(version)) return;
        this.deps.onSpeechStart();
        const result = await this.deps.synthesize(clean);
        if (!this.isCurrent(version)) return;
        if (result.audioBase64) {
          await this.deps.playback.enqueueEncoded(result.audioBase64);
          return;
        }
        await this.speakWithBrowser(result.text || clean, version, result.rate ?? 1);
      } catch (e: unknown) {
        this.deps.onLevel(0);
        if (this.isCurrent(version) && !this.errorReported) {
          this.errorReported = true;
          this.deps.onError(ipcErrorMessage(e, 'Could not synthesize speech.'));
        }
      } finally {
        this.pending--;
      }
    });
  }

  /** Resolves once everything queued so far has been synthesized and scheduled. */
  whenIdle(): Promise<void> {
    return this.queue;
  }

  /** Stop speaking immediately and drop the rest of the interrupted reply. */
  cancel(): void {
    this.version++;
    this.deps.playback.flush();
    try {
      this.deps.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    this.deps.onLevel(0);
  }

  dispose(): void {
    this.disposed = true;
    this.cancel();
  }

  private isCurrent(version: number): boolean {
    return !this.disposed && version === this.version;
  }

  private speakWithBrowser(text: string, version: number, rate: number): Promise<void> {
    const synth = this.deps.speechSynthesis;
    if (!synth || !this.isCurrent(version)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      // Speaking speed from Settings → Voice (sent by the host with text-only results).
      utterance.rate = rate;
      utterance.onstart = () => this.deps.onLevel(0.45);
      const done = () => {
        this.deps.onLevel(0);
        resolve();
      };
      utterance.onend = done;
      utterance.onerror = done; // also fires with "interrupted" when cancel() runs
      synth.speak(utterance);
    });
  }
}
