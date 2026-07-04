import type { VoiceCallResolution } from '@flexcrew/core/services/voice/index.js';
import { CascadeEngine, type CascadeApi } from './cascade.js';
import { GeminiLiveEngine, type GeminiLiveApi } from './geminiLive.js';
import { OpenAIRealtimeEngine, type OpenAIRealtimeApi } from './openaiRealtime.js';
import type { CallEngine, CallMediaProbe } from './types.js';

export type { CallEngine, CallEngineEvent, CallEngineSink, CallMediaProbe, TranscriptRole, VisualSource } from './types.js';
export { isCancelledError } from './cancel.js';

export interface CallEngineDeps {
  api: OpenAIRealtimeApi & GeminiLiveApi & CascadeApi;
  media: CallMediaProbe;
  sessionName: () => string;
  /** Read live so a settings change applies mid-call: may the user interrupt a Cascade reply by talking? */
  interruptBySpeaking: () => boolean;
}

/** Build the engine adapter matching a call-scoped resolution (Strategy factory). */
export function createCallEngine(resolution: VoiceCallResolution, deps: CallEngineDeps): CallEngine {
  switch (resolution.engine) {
    case 'openai-realtime':
      return new OpenAIRealtimeEngine(resolution, deps.api, deps.media);
    case 'gemini-live':
      return new GeminiLiveEngine(resolution, deps.api, deps.media);
    case 'cascade':
      return new CascadeEngine(resolution, deps.api, deps.media, deps.sessionName, deps.interruptBySpeaking);
  }
}

/** Status line shown while an engine connects. */
export function connectingStatus(resolution: VoiceCallResolution): string {
  switch (resolution.engine) {
    case 'openai-realtime':
      return 'Connecting OpenAI Realtime…';
    case 'gemini-live':
      return 'Connecting Gemini Live…';
    case 'cascade':
      return `Starting Voice with ${resolution.badgeLabel}…`;
  }
}
