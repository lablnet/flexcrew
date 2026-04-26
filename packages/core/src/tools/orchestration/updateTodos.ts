/**
 * Orchestration tool: update the session todo list shown in the desktop Progress panel.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { applyTodoUpdates } from '../../services/agent/taskTodoRegistry.js';
import { UPDATE_TODOS_TOOL_DESCRIPTION } from '../../prompts/tools/orchestration/updateTodos.js';

const todoSchema = z.object({
  id: z.string().optional().describe('Existing todo id to update'),
  content: z.string().describe('Todo step description'),
  status: z
    .enum(['pending', 'in_progress', 'completed', 'cancelled'])
    .describe('Current status of this step'),
});

const schema = z.object({
  todos: z.array(todoSchema).min(1).describe('Todo items to create or update'),
  merge: z
    .boolean()
    .optional()
    .describe('Merge with existing todos (default true). Set false to replace all.'),
});

/**
 * Updates in-memory session todos for the desktop Progress panel.
 *
 * @since 0.1.0
 */
export class UpdateTodosTool extends CoreTool<typeof schema> {
  name = 'update_todos';
  description = UPDATE_TODOS_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ todos, merge }: z.infer<typeof schema>): Promise<string> {
    const updated = applyTodoUpdates(todos, merge ?? true);
    return `[TODOS]\n${JSON.stringify(updated)}`;
  }
}