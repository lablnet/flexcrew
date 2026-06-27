import { AIMessage, HumanMessage } from '@flexcrew/core';
import { getIntegrationRuntime, getCurrentState, publishSettingsState, sendMessage } from '../agentHost.js';

const MAX_TOOL_RESULT_CHARS = 4_000;

/**
 * Execute a workspace task requested by OpenAI Realtime or Gemini Live through FlexCrew's
 * real agent pipeline (preserving role policies, workspace boundaries, MCP connectors, and approvals).
 */
export async function runVoiceAgentTask(task: string): Promise<string> {
  const trimmed = task.trim();
  if (!trimmed) return 'No task was provided.';

  const runtime = getIntegrationRuntime();
  if (!runtime) {
    return 'FlexCrew agent is not initialized yet.';
  }

  const prevAnswer = runtime.agent.getLastAiContent();
  const ok = await sendMessage(trimmed);
  if (!ok) {
    return 'The FlexCrew task could not start right now (another turn may be running or setup/workspace folder is needed).';
  }

  const nextAnswer = runtime.agent.getLastAiContent();
  if (!nextAnswer || nextAnswer === prevAnswer) {
    return 'Task completed in the active FlexCrew workspace.';
  }
  return nextAnswer.length > MAX_TOOL_RESULT_CHARS
    ? `${nextAnswer.slice(0, MAX_TOOL_RESULT_CHARS)}\n[Truncated — full details are in the chat transcript.]`
    : nextAnswer;
}

/**
 * Persist finalized user/assistant transcripts from Native Realtime / Gemini Live calls
 * directly into the active FlexCrew SQLite session so voice and text share one continuous thread.
 */
export function recordVoiceTranscript(role: 'user' | 'assistant', text: string, modelLabel?: string): boolean {
  const clean = text.trim();
  if (!clean) return false;
  const runtime = getIntegrationRuntime();
  const state = getCurrentState();
  if (!runtime || !state) return false;

  const timestamp = new Date().toISOString();
  const message =
    role === 'user'
      ? new HumanMessage({
          content: clean,
          additional_kwargs: { timestamp, via: 'voice' },
        })
      : new AIMessage({
          content: clean,
          additional_kwargs: { timestamp, via: 'voice', voiceModel: modelLabel },
        });

  runtime.agent.context.state.messages.push(message);
  runtime.agent.saveHistory();
  publishSettingsState();
  return true;
}
