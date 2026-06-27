import { concatInt16 } from './pcmAudio.js';
import { AdaptiveVad, type VadOptions, type VadTransition } from './vadDetector.js';

export interface VadSegmenterOptions {
  /** VAD tuning, or a preconfigured detector (injected for tests). */
  vad?: VadOptions | AdaptiveVad;
  /**
   * Number of most recent silent chunks kept as pre-roll so the first syllable of an
   * utterance is not clipped. With ~2048-sample capture buffers four chunks ≈ 170 ms.
   */
  preRollChunks?: number;
}

export interface VadSegmentResult {
  /** VAD transition produced by this chunk. */
  transition: VadTransition;
  /** Completed utterance (pre-roll + speech) when `transition === 'speech-end'`, else null. */
  segment: Int16Array | null;
}

/**
 * Splits a continuous 16 kHz PCM stream into utterances using {@link AdaptiveVad}.
 *
 * Shared by desktop dictation and Cascade voice calls so both keep the same pre-roll and
 * segmentation behaviour. Silence is held in a bounded ring buffer (always push, drop the
 * oldest while over capacity) and prepended to the utterance when speech starts.
 */
export class VadSegmenter {
  private readonly vad: AdaptiveVad;
  private readonly preRollChunks: number;
  private preRoll: Int16Array[] = [];
  private speech: Int16Array[] = [];

  constructor(options: VadSegmenterOptions = {}) {
    this.vad = options.vad instanceof AdaptiveVad ? options.vad : new AdaptiveVad(options.vad);
    const preRoll = options.preRollChunks ?? 4;
    if (!Number.isInteger(preRoll) || preRoll < 0) {
      throw new RangeError('preRollChunks must be a non-negative integer.');
    }
    this.preRollChunks = preRoll;
  }

  /** True while the detector considers the user to be speaking. */
  get isSpeaking(): boolean {
    return this.vad.isSpeaking;
  }

  /** True when speech audio is buffered and not yet emitted as a segment. */
  get hasSpeech(): boolean {
    return this.speech.length > 0;
  }

  /** Number of buffered pre-roll chunks (exposed for diagnostics and tests). */
  get preRollLength(): number {
    return this.preRoll.length;
  }

  /**
   * Feed one PCM chunk with its normalized level. Returns the VAD transition and, on
   * `speech-end`, the completed utterance. Buffers are cleared once a segment is emitted.
   */
  process(pcm16: Int16Array, level: number, nowMs: number): VadSegmentResult {
    const transition = this.vad.process(level, nowMs);

    if (transition === 'speech-start') {
      // Promote pre-roll into the utterance so the onset is preserved.
      this.speech = [...this.preRoll, pcm16];
      this.preRoll = [];
      return { transition, segment: null };
    }

    if (transition === 'speech-end') {
      this.speech.push(pcm16);
      return { transition, segment: this.takeSpeech() };
    }

    if (this.vad.isSpeaking) {
      this.speech.push(pcm16);
    } else {
      this.pushPreRoll(pcm16);
    }
    return { transition, segment: null };
  }

  /**
   * Emit whatever speech is buffered right now (e.g. "send now" or stopping dictation)
   * and reset the detector. Returns null when no speech was captured.
   */
  flush(): Int16Array | null {
    const segment = this.speech.length > 0 ? this.takeSpeech() : null;
    this.reset();
    return segment;
  }

  /** Drop all buffered audio and reset the detector. */
  reset(): void {
    this.preRoll = [];
    this.speech = [];
    this.vad.reset();
  }

  private pushPreRoll(chunk: Int16Array): void {
    if (this.preRollChunks === 0) return;
    this.preRoll.push(chunk);
    while (this.preRoll.length > this.preRollChunks) this.preRoll.shift();
  }

  private takeSpeech(): Int16Array {
    const merged = concatInt16(this.speech);
    this.speech = [];
    return merged;
  }
}
