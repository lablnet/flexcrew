/** A function call the Realtime model made, read from a data channel event. */
export interface VoiceFunctionCall { callId: string; name: string; args: Record<string, unknown> }

export const RUN_TASK_FUNCTION = 'run_flexcrew_task';
const MAX_TASK_CHARS = 4000;
const MAX_RESULT_CHARS = 1500;

/** Returns the call when the event is a finished function call; anything else (or malformed arguments) gives null. */
export function parseFunctionCall(event: unknown): VoiceFunctionCall | null {
  const msg = event as { type?: string; call_id?: string; name?: string; arguments?: string } | null;
  if (msg?.type !== 'response.function_call_arguments.done' || !msg.call_id || !msg.name) return null;
  try {
    const args = JSON.parse(msg.arguments ?? '{}') as unknown;
    return args && typeof args === 'object' && !Array.isArray(args) ? { callId: msg.call_id, name: msg.name, args: args as Record<string, unknown> } : null;
  } catch {
    return null;
  }
}

/** The task text from a `run_flexcrew_task` call, or null when it is missing or empty. */
export function taskFrom(call: VoiceFunctionCall): string | null {
  if (call.name !== RUN_TASK_FUNCTION || typeof call.args.task !== 'string') return null;
  const task = call.args.task.trim().slice(0, MAX_TASK_CHARS);
  return task || null;
}

/** Messages that give a function's result back to the model and ask it to speak. */
export function functionResultMessages(callId: string, output: string): string[] {
  return [
    JSON.stringify({ type: 'conversation.item.create', item: { type: 'function_call_output', call_id: callId, output } }),
    JSON.stringify({ type: 'response.create' }),
  ];
}

/** A notice that is not from the user (the model is told so), e.g. a task finished. */
export function noticeMessages(text: string): string[] {
  return [
    JSON.stringify({ type: 'conversation.item.create', item: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `[Notice from FlexCrew, not spoken by the user] ${text.slice(0, MAX_RESULT_CHARS)}` }] } }),
    JSON.stringify({ type: 'response.create' }),
  ];
}
