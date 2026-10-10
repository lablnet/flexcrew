import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { WATCH_BACKGROUND_TASK_TOOL_DESCRIPTION } from '../../prompts/tools/task/wakeUps.js';
import { hostWakesChats } from '../../services/agent/backgroundWork.js';
import { taskOutputReader, watchTaskOutput } from '../../services/agent/wakeUps.js';
import { activeTasks } from '../../services/tasks/activeTasks.js';
import { owningSessionName } from '../../utils/sessionNames.js';

const watchBackgroundTaskSchema = z.object({
  task_id: z.string().max(100).describe('The id of a running background command of this chat.'),
  text: z.string().describe('The exact text to wait for in its output. Case matters.'),
  timeout_seconds: z.number().optional().describe('Give up after this many seconds and be told so.'),
});

/** Lets a primary agent be woken when a background command prints something (`services/agent/wakeUps.ts`). */
export class WatchBackgroundTaskTool extends CoreTool<typeof watchBackgroundTaskSchema> {
  name = 'watch_background_task';
  description = WATCH_BACKGROUND_TASK_TOOL_DESCRIPTION;
  schema = watchBackgroundTaskSchema;

  async _call({ task_id, text, timeout_seconds }: z.infer<typeof watchBackgroundTaskSchema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent || parent.agent.config.isSubagent) return '[DENIED] Only the chat\'s own agent can watch a background command.';
    if (!hostWakesChats()) return '[ERROR] This host cannot wake you. Read the output with get_background_task_output when you need it.';
    const reader = taskOutputReader(this.workspace.root, task_id);
    // A command of another folder looks exactly like a missing one.
    if (!reader) return `[ERROR] No background command ${task_id} in this chat's folder. Use list_background_tasks.`;
    const result = watchTaskOutput({ owner: owningSessionName(parent.agent), taskId: task_id, command: activeTasks.get(task_id)?.command ?? task_id, text, seconds: timeout_seconds }, reader);
    if (!result.ok) return `[ERROR] ${result.reason}`;
    return `[OK] You will be woken when ${task_id} prints that text, or after ${result.seconds} seconds if it does not (${result.id}). Carry on with other work or end your turn; do not poll its output.`;
  }
}
