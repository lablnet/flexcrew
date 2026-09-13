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
  /**
   * Say a short status notice from FlexCrew (not the user's words, never saved as a transcript).
   * Cascade speaks it directly and drops it while busy; live engines ask the model to relay it.
   */
  announce?: (text: string) => boolean;
  /** Stream a changed live camera/screen frame (no-op for engines without live vision). */
  sendFrame: (frame: SampledVideoFrame, source: VisualSource) => void;
  /** Ask about a freshly captured frame right now ("Snap & Ask"). */
  askAboutFrame: (frame: SampledVideoFrame, source: VisualSource, prompt: string) => Promise<void>;
  /** Mirror the controller's mute state (engines stop reporting levels / sending audio). */
  setMuted: (muted: boolean) => void;
  /** Send buffered speech immediately instead of waiting for end-of-speech (Cascade only). */
  flushSpeechNow?: () => void;
  /** Stop FlexCrew mid-reply and start listening right away (Cascade only; live engines interrupt by voice). */
  interrupt?: () => void;
  /**
   * True while an agent turn this call started is still running (the chat is still being written).
   * Hanging up then stops that turn like the chat's Stop button, which keeps the partial reply.
   */
  hasActiveReply?: () => boolean;
  dispose: () => void;
}


/** Rejection used when a call start was superseded (ended or restarted) mid-setup. */
export function cancelledError(): DOMException {
  return new DOMException('Voice call start was cancelled.', 'AbortError');
}

/** Throw {@link cancelledError} when the start was aborted or the engine was disposed meanwhile. */
export function throwIfCancelled(signal: AbortSignal, disposed: boolean): void {
  if (disposed || signal.aborted) throw cancelledError();
}

/** Bridge label shown while a voice-requested workspace task runs through the approval-checked agent. */
export const WORKSPACE_TASK_LABEL = 'Running FlexCrew workspace task…';
