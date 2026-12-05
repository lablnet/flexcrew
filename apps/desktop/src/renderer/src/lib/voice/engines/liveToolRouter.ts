/**
 * The one place a live call's function calls are routed: both call engines (OpenAI Realtime,
 * Gemini Live) hand every call here and only deliver the output. Arguments are read by core's
 * `parseLiveToolCall`, so a model can ask for nothing the tools do not document, and the host
 * checks each request again.
 */

import { parseLiveToolCall } from '@flexcrew/core/services/voice/liveTools.js';
import type { AgentApi } from '../../../../../shared/types/api.js';
import { ipcErrorMessage } from '../../ipcError.js';
import { WORKSPACE_TASK_LABEL } from './types.js';

export type LiveToolApi = Pick<AgentApi, 'runVoiceAgentTask' | 'flexPilotCallTask' | 'flexPilotCallStop'>;

/** Label shown on the call while Flex Pilot works on the screen. */
export const PILOT_TASK_LABEL = 'Flex Pilot is working on your screen…';

export interface LiveToolRun {
  /** What the call shows while the tool runs; null for a call answered at once. */
  label: string | null;
  /** A line for the call's transcript; null for none. */
  transcript: string | null;
  /** The text the model receives. It never rejects: failures are text too, so the model never stalls. */
  output: Promise<string>;
}

function failed(what: string) {
  return (error: unknown) => `Error: ${what} — ${ipcErrorMessage(error, 'unknown error')}`;
}

export function runLiveTool(api: LiveToolApi, name: string, rawArgs: unknown): LiveToolRun {
  const call = parseLiveToolCall(name, rawArgs);
  switch (call.tool) {
    case 'workspace':
      return {
        label: WORKSPACE_TASK_LABEL,
        transcript: `Running task: ${call.task}`,
        output: api.runVoiceAgentTask(call.task, { newSession: call.newSession }).catch(failed('the workspace task failed')),
      };
    case 'pilot':
      return {
        label: PILOT_TASK_LABEL,
        transcript: `Flex Pilot: ${call.task}`,
        output: api.flexPilotCallTask(call.task, call.mode, call.app).catch(failed('Flex Pilot failed')),
      };
    case 'pilot-stop':
      return { label: null, transcript: 'Flex Pilot stopped', output: api.flexPilotCallStop().catch(failed('Flex Pilot could not stop')) };
    case 'invalid':
      return { label: null, transcript: null, output: Promise.resolve(`Error: ${call.error}.`) };
  }
}
