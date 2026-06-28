/**
 * The single `run_flexcrew_task` function both realtime engines expose, so OpenAI Realtime and
 * Gemini Live describe the same tool. Only the schema dialect differs (JSON Schema vs Gemini's
 * upper-case OpenAPI subset).
 */
export const RUN_FLEXCREW_TASK_TOOL = {
  name: 'run_flexcrew_task',
  description:
    'Delegate a workspace action to FlexCrew (read or edit files, run workspace tools, search code/web, update designs/diagrams, use connected apps). FlexCrew asks the user for approval where required. Returns JSON: {"ok":true,"result":...} or {"ok":false,"error":...}.',
  taskDescription: 'Clear, complete natural-language request for FlexCrew to execute in the active workspace.',
} as const;

/** OpenAI Realtime session `tools` entry. */
export function openAiRunTaskTool() {
  return {
    type: 'function',
    name: RUN_FLEXCREW_TASK_TOOL.name,
    description: RUN_FLEXCREW_TASK_TOOL.description,
    parameters: {
      type: 'object',
      properties: { task: { type: 'string', description: RUN_FLEXCREW_TASK_TOOL.taskDescription } },
      required: ['task'],
    },
  };
}

/** Gemini Live `functionDeclarations` entry. */
export function geminiRunTaskDeclaration() {
  return {
    name: RUN_FLEXCREW_TASK_TOOL.name,
    description: RUN_FLEXCREW_TASK_TOOL.description,
    parameters: {
      type: 'OBJECT',
      properties: { task: { type: 'STRING', description: RUN_FLEXCREW_TASK_TOOL.taskDescription } },
      required: ['task'],
    },
  };
}
