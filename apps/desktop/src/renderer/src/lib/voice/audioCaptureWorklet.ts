/**
 * Modern off-main-thread AudioWorklet microphone capture with automatic fallback to
 * ScriptProcessorNode, plus a real-time Web Audio AnalyserNode meter for remote WebRTC streams.
 */

const WORKLET_PROCESSOR_NAME = 'flexcrew-pcm-capture-processor';

const WORKLET_SOURCE = `
class FlexCrewPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (!channel) return true;
    let srcIdx = 0;
    while (srcIdx < channel.length) {
      const space = this._buffer.length - this._offset;
      const copyCount = Math.min(space, channel.length - srcIdx);
      this._buffer.set(channel.subarray(srcIdx, srcIdx + copyCount), this._offset);
      this._offset += copyCount;
      srcIdx += copyCount;
      if (this._offset >= this._buffer.length) {
        const out = this._buffer.slice(0);
        this.port.postMessage(out, [out.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', FlexCrewPcmCaptureProcessor);
`;

export interface AudioCaptureHandle {
  readonly sampleRate: number;
  dispose: () => void;
}

export interface AudioCaptureOptions {
  /**
   * Aborting before setup finishes rejects with an `AbortError` and releases the AudioContext;
   * aborting afterwards disposes the returned handle.
   */
  signal?: AbortSignal;
}

function abortError(): DOMException {
  return new DOMException('Audio capture was cancelled.', 'AbortError');
}

/**
 * Attach a PCM Float32 capture pipeline to an existing microphone MediaStream.
 * Prefers AudioWorkletNode (off-main-thread, zero UI jank) and degrades cleanly to ScriptProcessorNode.
 */
export async function startAudioCapture(
  stream: MediaStream,
  onSamples: (samples: Float32Array, sampleRate: number) => void,
  options: AudioCaptureOptions = {}
): Promise<AudioCaptureHandle> {
  const { signal } = options;
  if (signal?.aborted) throw abortError();

  const ctx = new AudioContext();
  const closeContext = () => {
    if (ctx.state !== 'closed') void ctx.close();
  };
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  if (signal?.aborted) {
    closeContext();
    throw abortError();
  }
  const source = ctx.createMediaStreamSource(stream);

  /** Wire the abort signal to an already-built handle so late aborts still release audio. */
  const bindAbort = (handle: AudioCaptureHandle): AudioCaptureHandle => {
    signal?.addEventListener('abort', () => handle.dispose(), { once: true });
    return handle;
  };

  // Prefer AudioWorklet when available.
  if (ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined') {
    let blobUrl: string | null = null;
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(blobUrl);
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
      if (signal?.aborted) {
        try { source.disconnect(); } catch { /* ignore */ }
        closeContext();
        throw abortError();
      }

      const workletNode = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      let disposed = false;

      workletNode.port.onmessage = (event: MessageEvent<Float32Array>) => {
        if (disposed || !event.data) return;
        onSamples(event.data, ctx.sampleRate);
      };

      source.connect(workletNode);
      workletNode.connect(silentGain);
      silentGain.connect(ctx.destination);

      return bindAbort({
        sampleRate: ctx.sampleRate,
        dispose: () => {
          if (disposed) return;
          disposed = true;
          workletNode.port.onmessage = null;
          try { workletNode.disconnect(); } catch { /* ignore */ }
          try { silentGain.disconnect(); } catch { /* ignore */ }
          try { source.disconnect(); } catch { /* ignore */ }
          closeContext();
        },
      });
    } catch (e: unknown) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      // Fall through to ScriptProcessorNode below.
    }
  }

  // Fallback for environments restricting Blob AudioWorklet modules.
  const processor = ctx.createScriptProcessor(2048, 1, 1);
  // Silent sink avoids audible loopback while keeping onaudioprocess ticking.
  const silentGain = ctx.createGain();
  silentGain.gain.value = 0;
  let disposed = false;

  processor.onaudioprocess = (ev) => {
    if (disposed) return;
    const channel = ev.inputBuffer.getChannelData(0);
    onSamples(new Float32Array(channel), ctx.sampleRate);
  };

  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(ctx.destination);

  return bindAbort({
    sampleRate: ctx.sampleRate,
    dispose: () => {
      if (disposed) return;
      disposed = true;
      processor.onaudioprocess = null;
      try { processor.disconnect(); } catch { /* ignore */ }
      try { silentGain.disconnect(); } catch { /* ignore */ }
      try { source.disconnect(); } catch { /* ignore */ }
      closeContext();
    },
  });
}

/** True when an error came from an aborted {@link startAudioCapture} (or similar cancelled step). */
export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

/**
 * Real-time 60fps amplitude meter for an incoming remote WebRTC MediaStream (e.g. OpenAI Realtime audio).
 */
export function startRemoteAudioMeter(
  stream: MediaStream,
  onLevel: (level: number) => void
): () => void {
  let ctx: AudioContext | null = null;
  let rafId = 0;
  let stopped = false;

  try {
    ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);

    const data = new Float32Array(analyser.fftSize);

    const tick = () => {
      if (stopped) return;
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const s = data[i]!;
        sum += s * s;
      }
      const rms = Math.sqrt(sum / data.length);
      onLevel(Math.min(1, Math.max(0, rms * 5.2)));
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      try { source.disconnect(); } catch { /* ignore */ }
      try { analyser.disconnect(); } catch { /* ignore */ }
      if (ctx && ctx.state !== 'closed') void ctx.close();
      onLevel(0);
    };
  } catch {
    return () => onLevel(0);
  }
}
