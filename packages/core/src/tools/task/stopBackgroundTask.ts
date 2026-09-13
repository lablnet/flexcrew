import { z } from 'zod';
import { CoreTool } from '../base.js';
import { stopBackgroundTaskById } from '../../services/tasks/taskManager.js';

const stopBackgroundTaskSchema = z.object({
  task_id: z.string().describe('The unique task ID to terminate')
});

export class StopBackgroundTaskTool extends CoreTool<typeof stopBackgroundTaskSchema> {
  name = 'stop_background_task';
  description = 'Stop (kill) a running background task process by its task ID.';
  schema = stopBackgroundTaskSchema;

  async _call({ task_id }: z.infer<typeof stopBackgroundTaskSchema>): Promise<string> {
    const result = stopBackgroundTaskById(task_id);
    return `${result.ok ? '[OK]' : '[ERROR]'} ${result.message}`;
  }
}
