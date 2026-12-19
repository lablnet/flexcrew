import { concatInt16 } from './pcmAudio.js';
import { AdaptiveVad, type VadOptions, type VadTransition } from './vadDetector.js';

/**
 * Default minimum voice for dictation and Cascade calls: 0.25 s of loud audio at 16 kHz.
 * Anything shorter is treated as a click or noise and never sent to speech-to-text.
 */
export const MIN_VOICED_SAMPLES_16K = 4_000;

export interface VadSegmenterOptions {
  /** VAD tuning, or a preconfigured detector (injected for tests). */
  vad?: VadOptions | AdaptiveVad;
  /**
   * Number of most recent silent chunks kept as pre-roll so the first syllable of an
   * utterance is not clipped. With ~2048-sample capture buffers four chunks ≈ 170 ms.
   */
  preRollChunks?: number;
  /**
   * Minimum number of loud ("voiced") samples a segment needs before it is emitted. Shorter
   * segments are clicks, coughs or keyboard taps; sending them to speech-to-text makes Whisper
   * return markers such as `[BLANK_AUDIO]`. Defaults to 0 (keep everything).
   */
  minVoicedSamples?: number;
  /** Level (0..1) at or above which a chunk counts as voiced. Defaults to 0.045. */
  voicedLevel?: number;
}

export interface VadSegmentResult {
  /** VAD transition produced by this chunk. */
  transition: VadTransition;
  /**
   * Completed utterance (pre-roll + speech) when `transition === 'speech-end'`, else null.
   * Also null on `speech-end` when the utterance had less voice than `minVoicedSamples`.
   */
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
  private readonly minVoicedSamples: number;
  private readonly voicedLevel: number;
  private preRoll: Int16Array[] = [];
  private speech: Int16Array[] = [];
  private voicedSamples = 0;

  constructor(options: VadSegmenterOptions = {}) {
    this.vad = options.vad instanceof AdaptiveVad ? options.vad : new AdaptiveVad(options.vad);
    const preRoll = options.preRollChunks ?? 4;
    if (!Number.isInteger(preRoll) || preRoll < 0) {
      throw new RangeError('preRollChunks must be a non-negative integer.');
    }
    this.preRollChunks = preRoll;
    this.minVoicedSamples = Math.max(0, options.minVoicedSamples ?? 0);
    this.voicedLevel = options.voicedLevel ?? 0.045;
  }

  /** True while the detector considers the user to be speaking. */
  get isSpeaking(): boolean {
    return this.vad.isSpeaking;
  }

  /** Below this level the room counts as quiet (see `AdaptiveVad.quietBelow`). */
  get quietBelow(): number {
    return this.vad.quietBelow;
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
    const voiced = level >= this.voicedLevel ? pcm16.length : 0;

    if (transition === 'speech-start') {
      // Promote pre-roll into the utterance so the onset is preserved.
      this.speech = [...this.preRoll, pcm16];
      this.preRoll = [];
      this.voicedSamples = voiced;
      return { transition, segment: null };
    }

    if (transition === 'speech-end') {
      this.speech.push(pcm16);
      return { transition, segment: this.takeSpeech() };
    }

    if (this.vad.isSpeaking) {
      this.speech.push(pcm16);
      this.voicedSamples += voiced;
    } else {
      this.pushPreRoll(pcm16);
    }
    return { transition, segment: null };
  }

  /**
   * A copy of the speech buffered so far, without emitting it (an early transcription while the
   * detector still waits for silence). Null when there is none or too little voice in it.
   */
  peek(): Int16Array | null {
    if (this.speech.length === 0 || this.voicedSamples < this.minVoicedSamples) return null;
    return concatInt16(this.speech);
  }

  /**
   * Emit whatever speech is buffered right now (e.g. "send now" or stopping dictation)
   * and reset the detector. Returns null when no speech (or too little voice) was captured.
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
    this.voicedSamples = 0;
    this.vad.reset();
  }

  private pushPreRoll(chunk: Int16Array): void {
    if (this.preRollChunks === 0) return;
    this.preRoll.push(chunk);
    while (this.preRoll.length > this.preRollChunks) this.preRoll.shift();
  }

  /** Merge and clear buffered speech; null when it holds too little voice to be worth sending. */
  private takeSpeech(): Int16Array | null {
    const enoughVoice = this.voicedSamples >= this.minVoicedSamples;
    const merged = enoughVoice ? concatInt16(this.speech) : null;
    this.speech = [];
    this.voicedSamples = 0;
    return merged;
  }
}
