/**
 * Orchestration tool: break a complex goal into ordered subtasks with roles.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import {
  PLAN_TASK_TOOL_DESCRIPTION,
  getPlanTaskPrompt,
} from '../../prompts/tools/orchestration/planTask.js';
import { setSessionTodos, todosFromPlanJson } from '../../services/agent/taskTodoRegistry.js';

const schema = z.object({
  goal: z.string().describe('The outcome to achieve'),
});

/**
 * Uses the primary agent to produce a JSON plan of subtasks and specialist roles.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class PlanTaskTool extends CoreTool<typeof schema> {
  name = 'plan_task';
  description = PLAN_TASK_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ goal }: z.infer<typeof schema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent) return '[ERROR] No primary agent context.';

    const raw = await parent.agent.askSideQuestion(getPlanTaskPrompt(goal));
    const todos = todosFromPlanJson(raw);
    if (todos.length > 0) setSessionTodos(todos);
    return `[PLAN]\n${raw}`;
  }
}