import type { CallMachineEvent, VoiceCallEngine } from '@flexcrew/core/services/voice/index.js';
import type { SampledVideoFrame } from '../frameSampler.js';

export type TranscriptRole = 'user' | 'assistant' | 'tool';
export type VisualSource = 'screen' | 'camera';

/**
 * Typed events an engine reports to the call controller. The controller feeds `state`
 * events into the core call reducer and routes the rest to transcript/level/presence hooks.
 */
export type CallEngineEvent =
  | { type: 'state'; event: CallMachineEvent }
  | { type: 'transcript'; role: TranscriptRole; text: string; final: boolean; appendDelta?: boolean }
  | { type: 'user-speaking'; speaking: boolean }
  | { type: 'input-level'; level: number }
  | { type: 'output-level'; level: number }
  /** The user started talking over the assistant; the host agent turn must be interrupted. */
  | { type: 'barge-in' };

export interface CallEngineSink {
  emit: (event: CallEngineEvent) => void;
}

/** Narrow, read-only view of the call's camera/screen media that engines may consult. */
export interface CallMediaProbe {
  hasScreenShare: () => boolean;
  hasCamera: () => boolean;
  captureSnapshot: () => { frame: SampledVideoFrame; source: VisualSource } | null;
}

/**
 * One voice-call transport (OpenAI Realtime, Gemini Live or Cascade).
 *
 * Contract:
 * - `start` resolves once audio is flowing. If `signal` aborts (call ended/restarted) it
 *   must release everything it acquired and reject or resolve without emitting further.
 * - After `dispose` no method emits events or talks to the host; calls become no-ops.
 * - The microphone stream is owned by the controller; engines never stop its tracks.
 */
export interface CallEngine {
  readonly kind: VoiceCallEngine;
  start: (mic: MediaStream, sink: CallEngineSink, signal: AbortSignal) => Promise<void>;
  /** Send a typed message while staying on the call. */
  sendText: (text: string) => void;
  /** Stream a changed live camera/screen frame (no-op for engines without live vision). */
  sendFrame: (frame: SampledVideoFrame, source: VisualSource) => void;
  /** Ask about a freshly captured frame right now ("Snap & Ask"). */
  askAboutFrame: (frame: SampledVideoFrame, source: VisualSource, prompt: string) => Promise<void>;
  /** Mirror the controller's mute state (engines stop reporting levels / sending audio). */
  setMuted: (muted: boolean) => void;
  /** Send buffered speech immediately instead of waiting for end-of-speech (Cascade only). */
  flushSpeechNow?: () => void;
  dispose: () => void;
}

