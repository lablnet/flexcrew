/**
 * The `run_flexcrew_task` function offered to live voice models (OpenAI Realtime, Gemini Live) so
 * they can hand workspace work to FlexCrew. It is not a FlexCrew `CoreTool`: the live model calls
 * it, and the host runs the request as a normal agent turn with the usual approvals. Each live
 * adapter wraps this text in its provider's schema format.
 */
export const RUN_FLEXCREW_TASK_TOOL = {
  name: 'run_flexcrew_task',
  description:
    'Delegate a workspace action to FlexCrew (read or edit files, run workspace tools, search code/web, update designs/diagrams, use connected apps). FlexCrew asks the user for approval where required. Returns JSON: {"ok":true,"result":...} or {"ok":false,"error":...}.',
  newSessionDescription:
    'Set to true to run the task in a NEW chat that works in the background, so this conversation stays free. Use it when the user asks for a new chat or session, or for work that is separate from what the current chat is doing. Leave it out to use the current chat. With a new chat the result comes later, not in the tool output.',
  taskDescription: 'Clear, complete natural-language request for FlexCrew to execute in the active workspace.',
} as const;
