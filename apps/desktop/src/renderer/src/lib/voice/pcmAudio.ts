/**
 * Pure PCM / WAV audio helpers and gapless Web Audio playback queue for voice dictation & live calls.
 */

/** Compute a perceptual 0..1 amplitude level from a Float32 audio buffer. */
export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!;
    sum += s * s;
  }
  const rms = Math.sqrt(sum / samples.length);
  // Apply a non-linear perceptual boost so normal conversational speech (0.015..0.15 RMS) drives clear waveform bars.
  return Math.min(1, Math.max(0, Math.pow(rms * 8.5, 0.75)));
}

/** Downsample mono Float32 samples to 16kHz signed 16-bit PCM using linear averaging. */
export function downsampleTo16k(samples: Float32Array, inputSampleRate: number): Int16Array {
  const targetRate = 16000;
  if (samples.length === 0) return new Int16Array(0);
  if (inputSampleRate <= targetRate) {
    const out = new Int16Array(samples.length);
    for (let i = 0; i < samples.length; i++) {
      const clamped = Math.max(-1, Math.min(1, samples[i]!));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const ratio = inputSampleRate / targetRate;
  const outLength = Math.max(1, Math.floor(samples.length / ratio));
  const out = new Int16Array(outLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < outLength) {
    const nextOffsetBuffer = Math.min(samples.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += samples[i]!;
      count++;
    }
    const avg = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, avg));
    out[offsetResult] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return out;
}

/** Concatenate multiple Int16Array chunks into one contiguous buffer. */
export function concatInt16(chunks: Int16Array[]): Int16Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const merged = new Int16Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

/** Convert raw byte buffer to base64 safely in chunked slices (avoids call-stack overflow on large buffers). */
export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(bytes.length, i + chunkSize));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/** Encode Int16 PCM array directly as little-endian base64 (for Gemini Live `audio/pcm;rate=16000`). */
export function int16ToBase64(pcm16: Int16Array): string {
  const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  return bytesToBase64(bytes);
}

/** Encode mono 16-bit PCM as a standard 44-byte-header WAV file in base64 (universal STT input). */
export function encodeWavBase64(pcm16: Int16Array, sampleRate = 16000): string {
  const dataBytes = pcm16.byteLength;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // NumChannels = 1
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate = sampleRate * channels * bytesPerSample
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  new Uint8Array(buffer, 44).set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
  return bytesToBase64(new Uint8Array(buffer));
}

/** Decode little-endian base64 16-bit PCM (e.g. Gemini Live 24kHz audio) into Float32 samples. */
export function base64ToFloat32Pcm(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLen = binary.length;
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < byteLen; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(byteLen / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

/** When a scheduled clip becomes audible, relative to the moment it was scheduled. */
export interface ScheduledClip {
  /** Milliseconds from now until the clip starts playing (it queues behind earlier clips). */
  startInMs: number;
  durationMs: number;
}

/**
 * Gapless Web Audio PCM/encoded-audio playback queue with instant `.flush()` for barge-in.
 */
export class VoicePlaybackQueue {
  private ctx: AudioContext | null = null;
  private nextStartTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private playing = false;
  /** Bumped by flush()/dispose(); decodes started under an older version are discarded (barge-in). */
  private version = 0;
  private readonly onStateChange?: (playing: boolean, level: number) => void;

  constructor(onStateChange?: (playing: boolean, level: number) => void) {
    this.onStateChange = onStateChange;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === 'closed') {
      this.ctx = new AudioContext();
      this.nextStartTime = 0;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** Enqueue raw 24kHz mono 16-bit PCM (Gemini Live native audio). */
  enqueuePcm24k(base64: string): void {
    const samples = base64ToFloat32Pcm(base64);
    if (samples.length === 0) return;
    const ctx = this.ensureContext();
    const audioBuf = ctx.createBuffer(1, samples.length, 24000);
    audioBuf.copyToChannel(samples as unknown as Float32Array<ArrayBuffer>, 0);
    this.scheduleBuffer(ctx, audioBuf, computeRmsLevel(samples));
  }

  /**
   * Enqueue encoded audio (MP3/WAV from Cascade TTS). Resolves with when the clip will be heard,
   * or null when it was discarded because playback was flushed or disposed while decoding.
   */
  async enqueueEncoded(base64: string): Promise<ScheduledClip | null> {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const ctx = this.ensureContext();
    const version = this.version;
    const audioBuf = await ctx.decodeAudioData(bytes.buffer.slice(0));
    // The user may have barged in (flush) or the call ended (dispose) while decoding.
    if (version !== this.version || ctx !== this.ctx || ctx.state === 'closed') return null;
    const level = computeRmsLevel(audioBuf.getChannelData(0));
    const startAt = this.scheduleBuffer(ctx, audioBuf, level);
    return {
      startInMs: Math.max(0, (startAt - ctx.currentTime) * 1000),
      durationMs: audioBuf.duration * 1000,
    };
  }

  /** Schedule a buffer right after the previous one; returns its start time on the context clock. */
  private scheduleBuffer(ctx: AudioContext, buffer: AudioBuffer, level: number): number {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    if (!this.playing) {
      this.playing = true;
    }
    this.onStateChange?.(true, Math.max(0.25, level));

    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.playing = false;
        this.nextStartTime = 0;
        this.onStateChange?.(false, 0);
      }
    };

    source.start(startAt);
    return startAt;
  }

  /** Immediately stop all queued and playing audio (used on user barge-in or call end). */
  flush(): void {
    this.version++;
    for (const src of this.activeSources) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        /* already stopped */
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
    if (this.playing) {
      this.playing = false;
      this.onStateChange?.(false, 0);
    }
  }

  dispose(): void {
    this.flush();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close();
    }
    this.ctx = null;
  }
}
