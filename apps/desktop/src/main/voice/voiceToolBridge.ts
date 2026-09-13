import { appendExternalTurn, getIntegrationRuntime, sendMessage, voiceTasks } from '../agentHost.js';
import type { VoiceAgentTaskResult } from './voiceTaskHost.js';

const MAX_TOOL_RESULT_CHARS = 4_000;

export type { VoiceAgentTaskResult };

function truncate(text: string): string {
  return text.length > MAX_TOOL_RESULT_CHARS
    ? `${text.slice(0, MAX_TOOL_RESULT_CHARS)}\n[Truncated — full details are in the chat transcript.]`
    : text;
}

/**
 * Execute a workspace task requested by OpenAI Realtime or Gemini Live through FlexCrew's
 * real agent pipeline (preserving role policies, workspace boundaries, MCP connectors, and approvals).
 *
 * Never rejects: failures (busy agent, setup needed, thrown errors) come back as `{ ok: false }`
 * serialized to JSON, which is what the realtime model receives as the tool output.
 */
export async function runVoiceAgentTask(task: string, options: { newSession?: boolean } = {}): Promise<string> {
  return JSON.stringify(await executeVoiceAgentTask(task, options));
}

async function executeVoiceAgentTask(task: string, options: { newSession?: boolean }): Promise<VoiceAgentTaskResult> {
  const trimmed = task.trim();
  if (!trimmed) return { ok: false, error: 'No task was provided.' };
  // A new chat works in the background: the call is told it started, not what the result was.
  if (options.newSession) return voiceTasks.startInNewChat(trimmed);

  const runtime = getIntegrationRuntime();
  if (!runtime) return { ok: false, error: 'FlexCrew agent is not initialized yet.' };

  try {
    const prevAnswer = runtime.agent.getLastAiContent();
    const started = await sendMessage(trimmed);
    if (!started) {
      return {
        ok: false,
        error: 'The FlexCrew task could not start right now (another turn may be running or setup/workspace folder is needed).',
      };
    }
    const nextAnswer = runtime.agent.getLastAiContent();
    if (!nextAnswer || nextAnswer === prevAnswer) {
      return { ok: true, result: 'Task completed in the active FlexCrew workspace.' };
    }
    return { ok: true, result: truncate(nextAnswer) };
  } catch (error) {
    return { ok: false, error: truncate(error instanceof Error ? error.message : String(error)) };
  }
}

/**
 * Persist finalized user/assistant transcripts from Native Realtime / Gemini Live calls into the
 * active FlexCrew session so voice and text share one continuous thread. Writes made while a turn is
 * running are queued and flushed after it (see `ExternalTurnWriter`).
 */
export function recordVoiceTranscript(role: 'user' | 'assistant', text: string, modelLabel?: string): boolean {
  const result = appendExternalTurn({
    role,
    text,
    source: 'voice',
    metadata: role === 'assistant' ? { voiceModel: modelLabel } : undefined,
  });
  return !!result && result.status !== 'rejected';
}
