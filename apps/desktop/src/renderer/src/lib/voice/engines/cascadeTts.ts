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
  /**
   * Optional: reported when a sentence is about to become audible. `index` is the sentence's order
   * within the current turn (reset by `beginTurn()`/`cancel()`); `startInMs` is how long from now
   * until it is heard (audio queues behind earlier sentences). Never reported for cancelled speech.
   */
  onSentenceStart?: (index: number, sentence: string, startInMs: number) => void;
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
  /** Order of the next enqueued sentence within the current turn. */
  private nextIndex = 0;

  constructor(private readonly deps: CascadeSpeechDeps) {}

  /** True while sentences are queued, synthesizing, or audio is still playing. */
  get isBusy(): boolean {
    return this.pending > 0 || this.deps.playback.isPlaying;
  }

  /** Allow a new failure report for the next assistant turn. */
  beginTurn(): void {
    this.errorReported = false;
    this.nextIndex = 0;
  }

  enqueue(sentence: string): void {
    const clean = sentence.trim();
    if (!clean || this.disposed) return;
    const version = this.version;
    const index = this.nextIndex++;
    this.pending++;
    this.queue = this.queue.then(async () => {
      try {
        if (!this.isCurrent(version)) return;
        this.deps.onSpeechStart();
        const result = await this.deps.synthesize(clean);
        if (!this.isCurrent(version)) return;
        if (result.audioBase64) {
          const clip = await this.deps.playback.enqueueEncoded(result.audioBase64);
          // A null clip was flushed while decoding; it will never be heard.
          if (clip && this.isCurrent(version)) this.deps.onSentenceStart?.(index, clean, clip.startInMs);
          return;
        }
        await this.speakWithBrowser(result.text || clean, version, result.rate ?? 1, () => {
          // Browser speech has no schedule: it is audible the moment the utterance starts.
          if (this.isCurrent(version)) this.deps.onSentenceStart?.(index, clean, 0);
        });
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
    this.nextIndex = 0;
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

  private speakWithBrowser(text: string, version: number, rate: number, onStart: () => void): Promise<void> {
    const synth = this.deps.speechSynthesis;
    if (!synth || !this.isCurrent(version)) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      // Speaking speed from Settings → Voice (sent by the host with text-only results).
      utterance.rate = rate;
      utterance.onstart = () => {
        this.deps.onLevel(0.45);
        onStart();
      };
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
