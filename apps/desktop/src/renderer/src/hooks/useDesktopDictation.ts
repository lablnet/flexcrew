import { useMemo } from 'react';
import type { DictationAdapter, DictationCallbacks } from '@flexcrew/client/hooks/useSpeechInput.js';
import type { TranscribeAudioInput, TranscribeAudioOutput, VoicePresencePatch } from '../../../shared/types/voice.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { computeRmsLevel, downsampleTo16k, encodeWavBase64 } from '../lib/voice/pcmAudio.js';
import { startAudioCapture, type AudioCaptureHandle } from '../lib/voice/audioCaptureWorklet.js';
import { createPatchThrottle, type PatchThrottle } from '../lib/voice/trailingThrottle.js';
import { MIN_VOICED_SAMPLES_16K, VadSegmenter } from '../lib/voice/vadSegmenter.js';
import { isCancelledError } from '../lib/voice/engines/cancel.js';
import { EarlyPause } from '../lib/voice/earlyPause.js';
import { PartialTranscripts } from '../lib/voice/partialTranscripts.js';

const SAMPLE_RATE = 16_000;
const MIN_CHUNK_SAMPLES = SAMPLE_RATE * 0.35; // Ignore sub-350ms clicks/pops
const PRESENCE_INTERVAL_MS = 140;

export interface DictationTransport {
  transcribeAudio: (input: TranscribeAudioInput) => Promise<TranscribeAudioOutput>;
  updatePresence?: (patch: Pick<VoicePresencePatch, 'dictating' | 'inputLevel'>) => void;
  deviceId?: string;
  /**
   * One spoken request, then stop by itself (the Flex Pilot bar): the first phrase ends the
   * dictation, and it is transcribed early, in the pause at its end, when nothing follows. Its
   * words are shown while it is said (a partial transcription about once a second).
   */
  oneRequest?: boolean;
}

/** An early transcription of the request so far; dropped when the speaker went on. */
interface EarlyTranscript {
  text: Promise<string | null>;
  valid: boolean;
}

/** State of one start() → stop()/abort() cycle; segments capture it so late results land correctly. */
interface DictationSession {
  readonly callbacks: DictationCallbacks;
  readonly abort: AbortController;
  readonly segmenter: VadSegmenter;
  readonly inFlight: Set<Promise<void>>;
  stream: MediaStream | null;
  capture: AudioCaptureHandle | null;
  /** Mic released; no new audio is accepted. */
  closed: boolean;
  /** Results must be discarded. */
  aborted: boolean;
  /** One-request sessions: when the pause after speech began, and its early transcript. */
  pause: EarlyPause | null;
  early: EarlyTranscript | null;
  /** One-request sessions: the words shown while the request is said. */
  partials: PartialTranscripts | null;
}

function micErrorMessage(e: unknown): string {
  return e instanceof Error && e.name === 'NotAllowedError'
    ? 'Microphone permission denied. Grant access in Settings → Voice or your computer’s privacy settings.'
    : 'Could not access microphone.';
}

/**
 * Create a streaming microphone dictation adapter backed by Electron host STT (Cloud or Local Offline).
 * Uses off-main-thread AudioWorklet capture + VAD segmentation to transcribe completed phrases
 * continuously so the user can keep typing and editing while speaking.
 *
 * Every start() creates a session. stop()/abort() cancel a start that is still acquiring the
 * microphone, each segment's transcript goes to the callbacks of the session that recorded it,
 * and stop() waits for all in-flight segments before reporting `onEnd`/`onTranscribing(false)`.
 */
export function createElectronDictationAdapter(transport: DictationTransport): DictationAdapter {
  let current: DictationSession | null = null;
  const presence: PatchThrottle<Pick<VoicePresencePatch, 'dictating' | 'inputLevel'>> | null = transport.updatePresence
    ? createPatchThrottle(PRESENCE_INTERVAL_MS, transport.updatePresence)
    : null;

  /** Release the microphone/audio graph of a session (idempotent). */
  const closeAudio = (session: DictationSession) => {
    if (session.closed) return;
    session.closed = true;
    session.abort.abort();
    session.capture?.dispose();
    session.capture = null;
    session.stream?.getTracks().forEach((track) => track.stop());
    session.stream = null;
    if (current === session) current = null;
    presence?.cancel();
    presence?.flush({ dictating: false, inputLevel: 0 });
  };

  const transcribe = async (pcm16: Int16Array): Promise<string> =>
    (await transport.transcribeAudio({ audioBase64: encodeWavBase64(pcm16, SAMPLE_RATE), mimeType: 'audio/wav' })).text.trim();

  /** The early transcript when it covers everything said and is not empty; null otherwise (or when it failed). */
  const earlyText = async (early: EarlyTranscript | null): Promise<string | null> => {
    if (!early?.valid) return null;
    const text = await early.text;
    return text && early.valid ? text : null;
  };

  /** A one-request session's request is complete: release the microphone, transcribe, and end. */
  const finishRequest = (session: DictationSession, pcm16: Int16Array) => {
    const early = session.early;
    session.early = null;
    session.partials?.stop();
    closeAudio(session);
    const { callbacks } = session;
    const job = (async () => {
      try {
        if (pcm16.length >= MIN_CHUNK_SAMPLES) {
          callbacks.onTranscribing?.(true);
          callbacks.onTranscript('Transcribing…', false);
          const text = (await earlyText(early)) ?? (await transcribe(pcm16));
          if (session.aborted) return;
          callbacks.onTranscript(text, Boolean(text));
        }
      } catch (e: unknown) {
        if (session.aborted) return;
        callbacks.onError?.(ipcErrorMessage(e, 'Speech transcription failed.'));
        return;
      }
      if (session.aborted) return;
      callbacks.onTranscribing?.(false);
      callbacks.onEnd?.();
    })();
    session.inFlight.add(job);
    void job.finally(() => session.inFlight.delete(job));
  };

  const transcribeSegment = (session: DictationSession, pcm16: Int16Array) => {
    if (pcm16.length < MIN_CHUNK_SAMPLES || session.aborted) return;
    const { callbacks } = session;
    callbacks.onTranscribing?.(true);
    callbacks.onTranscript('Transcribing…', false);

    const job = (async () => {
      try {
        const text = await transcribe(pcm16);
        if (session.aborted) return;
        callbacks.onTranscript(text, Boolean(text));
      } catch (e: unknown) {
        if (session.aborted) return;
        // Includes "backend not configured" errors from the host (resolved backend 'none').
        callbacks.onError?.(ipcErrorMessage(e, 'Speech transcription failed.'));
        closeAudio(session);
      }
    })();
    session.inFlight.add(job);
    void job.finally(() => {
      session.inFlight.delete(job);
      // While still recording, clear the busy flag here; after stop(), stop() reports it.
      if (session.inFlight.size === 0 && !session.closed && !session.aborted) callbacks.onTranscribing?.(false);
    });
  };

  const onSamples = (session: DictationSession, input: Float32Array, sampleRate: number) => {
    if (session.closed) return;
    const level = computeRmsLevel(input);
    session.callbacks.onLevel?.(level);
    presence?.push({ dictating: true, inputLevel: level });

    const now = Date.now();
    const { transition, segment } = session.segmenter.process(downsampleTo16k(input, sampleRate), level, now);
    if (transition === 'speech-start') {
      session.callbacks.onTranscript('Listening…', false);
      session.pause?.reset();
      session.early = null;
      session.partials?.speechStarted(now);
    }
    if (segment && session.pause) return finishRequest(session, segment);
    if (segment) return transcribeSegment(session, segment);
    if (!session.pause || !session.segmenter.isSpeaking) return;
    const event = session.pause.feed(level, now, session.segmenter.quietBelow);
    if (event === 'resumed' && session.early) {
      session.early.valid = false;
      session.early = null;
    }
    if (event === 'start') {
      const sofar = session.segmenter.peek();
      if (!sofar || sofar.length < MIN_CHUNK_SAMPLES) return;
      // A failed early run is not an error: the whole request is transcribed at the end instead.
      session.early = { text: transcribe(sofar).catch(() => null), valid: true };
      return;
    }
    // While the speaker pauses the early run covers what was said; partials go on when they talk.
    if (!session.early) showPartial(session, now);
  };

  /** Transcribe the request so far, when one is due, and show its words; nothing else waits on it. */
  const showPartial = (session: DictationSession, now: number) => {
    const partials = session.partials;
    if (!partials?.due(now)) return;
    const sofar = session.segmenter.peek();
    if (!sofar || sofar.length < MIN_CHUNK_SAMPLES) return;
    const ticket = partials.begin(now);
    void transcribe(sofar)
      .catch(() => null)
      .then((text) => {
        const words = partials.settle(ticket, text);
        if (words && !session.closed && !session.aborted) session.callbacks.onTranscript(words, false);
      });
  };

  return {
    get supported(): boolean {
      return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    },

    async start(callbacks: DictationCallbacks): Promise<void> {
      // A previous session that is still stopping keeps delivering its own results.
      if (current) closeAudio(current);
      const session: DictationSession = {
        callbacks,
        abort: new AbortController(),
        segmenter: new VadSegmenter({ vad: { silenceHangoverMs: 950, maxUtteranceMs: 14_000 }, minVoicedSamples: MIN_VOICED_SAMPLES_16K }),
        inFlight: new Set(),
        stream: null,
        capture: null,
        closed: false,
        aborted: false,
        pause: transport.oneRequest ? new EarlyPause() : null,
        early: null,
        partials: transport.oneRequest ? new PartialTranscripts() : null,
      };
      current = session;

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(transport.deviceId ? { deviceId: { ideal: transport.deviceId } } : {}),
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
        });
      } catch (e: unknown) {
        if (session.closed) return;
        closeAudio(session);
        callbacks.onError?.(micErrorMessage(e));
        return;
      }
      if (session.closed) {
        // stop()/abort() ran while the permission prompt was up.
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      session.stream = stream;
      presence?.push({ dictating: true, inputLevel: 0 });

      try {
        const capture = await startAudioCapture(stream, (input, rate) => onSamples(session, input, rate), {
          signal: session.abort.signal,
        });
        if (session.closed) {
          capture.dispose();
          return;
        }
        session.capture = capture;
      } catch (e: unknown) {
        if (session.closed || isCancelledError(e)) return;
        closeAudio(session);
        callbacks.onError?.(ipcErrorMessage(e, 'Could not start audio capture.'));
      }
    },

    async stop(): Promise<void> {
      const session = current;
      if (!session) return;
      closeAudio(session);
      const tail = session.segmenter.flush();
      if (tail) transcribeSegment(session, tail);
      await Promise.allSettled([...session.inFlight]);
      if (session.aborted) return;
      session.callbacks.onTranscribing?.(false);
      session.callbacks.onEnd?.();
    },

    abort(): void {
      const session = current;
      if (!session) return;
      session.aborted = true;
      session.segmenter.reset();
      closeAudio(session);
    },
  };
}

/**
 * Desktop dictation adapter for the current window: the main window's agent API, or the scoped
 * API of the Desktop Crew or the Flex Pilot bar (which have no presence channel of their own).
 */
export function useDesktopDictation(deviceId?: string, oneRequest = false): DictationAdapter | null {
  return useMemo(() => {
    if (typeof window === 'undefined') return null;
    if (window.agentApi?.transcribeAudio) {
      return createElectronDictationAdapter({
        transcribeAudio: (input) => window.agentApi.transcribeAudio(input),
        updatePresence: (patch) => {
          void window.agentApi.updateVoicePresence?.(patch)?.catch(() => {});
        },
        deviceId,
        oneRequest,
      });
    }
    const scoped = window.crewApi ?? window.flexPilotBarApi;
    if (scoped?.transcribeAudio) {
      return createElectronDictationAdapter({ transcribeAudio: (input) => scoped.transcribeAudio(input), deviceId, oneRequest });
    }
    return null;
  }, [deviceId, oneRequest]);
}
