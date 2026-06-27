import { useMemo } from 'react';
import type { DictationAdapter, DictationCallbacks } from '@flexcrew/client/hooks/useSpeechInput.js';
import {
  computeRmsLevel,
  concatInt16,
  downsampleTo16k,
  encodeWavBase64,
} from '../lib/voice/pcmAudio.js';
import { startAudioCapture, type AudioCaptureHandle } from '../lib/voice/audioCaptureWorklet.js';
import { AdaptiveVad } from '../lib/voice/vadDetector.js';

const MIN_CHUNK_SAMPLES = 16000 * 0.35; // Ignore sub-350ms clicks/pops

interface DictationTransport {
  transcribeAudio: (input: { audioBase64: string; mimeType: string; language?: string }) => Promise<{ text: string }>;
  updatePresence?: (patch: { dictating?: boolean; inputLevel?: number }) => void;
  deviceId?: string;
}

/**
 * Create a streaming microphone dictation adapter backed by Electron host STT (Cloud or Local Offline).
 * Uses off-main-thread AudioWorklet capture + AdaptiveVad to flush completed phrases continuously
 * so the user can keep typing and editing while speaking.
 */
export function createElectronDictationAdapter(transport: DictationTransport): DictationAdapter {
  let stream: MediaStream | null = null;
  let capture: AudioCaptureHandle | null = null;
  let callbacks: DictationCallbacks | null = null;
  let chunks: Int16Array[] = [];
  let hasSpeechInBuffer = false;
  let stopping = false;
  let inFlightCount = 0;
  let lastPresenceUpdate = 0;
  const vad = new AdaptiveVad({ silenceHangoverMs: 950, maxUtteranceMs: 14_000 });

  const cleanupAudio = () => {
    capture?.dispose();
    capture = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    vad.reset();
    transport.updatePresence?.({ dictating: false, inputLevel: 0 });
  };

  const flushSegment = async (force = false) => {
    if (chunks.length === 0) return;
    if (!force && !hasSpeechInBuffer) {
      chunks = [];
      return;
    }
    const merged = concatInt16(chunks);
    chunks = [];
    hasSpeechInBuffer = false;
    if (merged.length < MIN_CHUNK_SAMPLES) return;

    inFlightCount++;
    callbacks?.onTranscribing?.(true);
    callbacks?.onTranscript('Transcribing…', false);

    try {
      const wavBase64 = encodeWavBase64(merged, 16000);
      const result = await transport.transcribeAudio({
        audioBase64: wavBase64,
        mimeType: 'audio/wav',
      });
      if (result.text.trim()) {
        callbacks?.onTranscript(result.text.trim(), true);
      } else {
        callbacks?.onTranscript('', false);
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Speech transcription failed.';
      callbacks?.onError?.(message);
      cleanupAudio();
    } finally {
      inFlightCount = Math.max(0, inFlightCount - 1);
      if (inFlightCount === 0) {
        callbacks?.onTranscribing?.(false);
      }
    }
  };

  return {
    get supported(): boolean {
      return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
    },

    async start(cb: DictationCallbacks): Promise<void> {
      cleanupAudio();
      callbacks = cb;
      chunks = [];
      hasSpeechInBuffer = false;
      stopping = false;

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
        const msg =
          e instanceof Error && e.name === 'NotAllowedError'
            ? 'Microphone permission denied. Grant access in Settings → Voice & Crews or System Settings.'
            : 'Could not access microphone.';
        cb.onError?.(msg);
        return;
      }

      transport.updatePresence?.({ dictating: true, inputLevel: 0 });

      capture = await startAudioCapture(stream, (input, sampleRate) => {
        if (stopping) return;
        const level = computeRmsLevel(input);
        cb.onLevel?.(level);

        const now = Date.now();
        if (now - lastPresenceUpdate > 140) {
          lastPresenceUpdate = now;
          transport.updatePresence?.({ dictating: true, inputLevel: level });
        }

        const pcm16 = downsampleTo16k(input, sampleRate);
        const transition = vad.process(level, now);

        if (vad.isSpeaking || transition === 'speech-start' || transition === 'speech-end') {
          chunks.push(pcm16);
          hasSpeechInBuffer = true;
          if (transition === 'speech-start') {
            cb.onTranscript('Listening…', false);
          }
        } else if (chunks.length < 4) {
          // Keep a short rolling pre-roll buffer so initial syllables aren't clipped.
          chunks.push(pcm16);
          if (chunks.length > 4) chunks.shift();
        }

        if (transition === 'speech-end') {
          void flushSegment(false);
        }
      });
    },

    async stop(): Promise<void> {
      stopping = true;
      cleanupAudio();
      await flushSegment(true);
      callbacks?.onEnd?.();
      callbacks = null;
    },

    abort(): void {
      stopping = true;
      chunks = [];
      hasSpeechInBuffer = false;
      cleanupAudio();
      callbacks = null;
    },
  };
}

/** Desktop dictation hook used across InputBar, AskFinance, and SideChatPanel. */
export function useDesktopDictation(deviceId?: string): DictationAdapter | null {
  return useMemo(() => {
    if (typeof window === 'undefined' || !window.agentApi?.transcribeAudio) return null;
    return createElectronDictationAdapter({
      transcribeAudio: (input) => window.agentApi.transcribeAudio(input),
      updatePresence: (patch) => {
        void window.agentApi.updateVoicePresence?.(patch);
      },
      deviceId,
    });
  }, [deviceId]);
}
