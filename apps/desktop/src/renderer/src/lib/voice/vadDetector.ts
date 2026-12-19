/**
 * Pure adaptive Voice Activity Detector (VAD) for real-time dictation segmentation
 * and Cascade Call turn-taking + barge-in detection.
 */

export interface VadOptions {
  /** Minimum normalized level (0..1) above adaptive floor to count as speech. */
  speechMargin?: number;
  /** Absolute floor below which audio is never considered speech. */
  minSpeechLevel?: number;
  /** Consecutive speech frames required to trigger speech-start (debounces clicks). */
  onsetFrames?: number;
  /** Silence duration in ms after speech before emitting speech-end. */
  silenceHangoverMs?: number;
  /** Maximum single utterance duration in ms before forcing a chunk flush. */
  maxUtteranceMs?: number;
}

export type VadTransition = 'none' | 'speech-start' | 'speech-end';

export class AdaptiveVad {
  private noiseFloor = 0.015;
  private speaking = false;
  private consecutiveSpeechFrames = 0;
  private speechStartedAt = 0;
  private lastSpeechAt = 0;

  private readonly speechMargin: number;
  private readonly minSpeechLevel: number;
  private readonly onsetFrames: number;
  private readonly silenceHangoverMs: number;
  private readonly maxUtteranceMs: number;

  constructor(options?: VadOptions) {
    this.speechMargin = options?.speechMargin ?? 0.035;
    this.minSpeechLevel = options?.minSpeechLevel ?? 0.045;
    this.onsetFrames = options?.onsetFrames ?? 2;
    this.silenceHangoverMs = options?.silenceHangoverMs ?? 800;
    this.maxUtteranceMs = options?.maxUtteranceMs ?? 20_000;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  /**
   * Below this level the room counts as quiet: halfway from its noise floor to where speech
   * starts. The floor only follows the room between utterances, so a soft word mid-request
   * cannot lift it over itself.
   */
  get quietBelow(): number {
    return this.noiseFloor + this.speechMargin / 2;
  }

  /** Process one normalized audio frame level (0..1) at timestamp `nowMs`. */
  process(level: number, nowMs: number): VadTransition {
    const threshold = Math.max(this.minSpeechLevel, this.noiseFloor + this.speechMargin);
    const active = level >= threshold;

    if (!this.speaking) {
      // Gently adapt ambient noise floor while silent.
      if (!active) {
        this.noiseFloor = this.noiseFloor * 0.94 + level * 0.06;
        this.consecutiveSpeechFrames = 0;
        return 'none';
      }
      this.consecutiveSpeechFrames++;
      if (this.consecutiveSpeechFrames >= this.onsetFrames) {
        this.speaking = true;
        this.speechStartedAt = nowMs;
        this.lastSpeechAt = nowMs;
        return 'speech-start';
      }
      return 'none';
    }

    if (active) {
      this.lastSpeechAt = nowMs;
    }

    const silenceElapsed = nowMs - this.lastSpeechAt;
    const utteranceElapsed = nowMs - this.speechStartedAt;
    if (silenceElapsed >= this.silenceHangoverMs || utteranceElapsed >= this.maxUtteranceMs) {
      this.speaking = false;
      this.consecutiveSpeechFrames = 0;
      return 'speech-end';
    }

    return 'none';
  }

  reset(): void {
    this.speaking = false;
    this.consecutiveSpeechFrames = 0;
    this.speechStartedAt = 0;
    this.lastSpeechAt = 0;
  }
}
