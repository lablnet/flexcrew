import { z } from 'zod';
import { CoreTool } from '../base.js';
import { activeTasks } from './activeTasks.js';

const stopBackgroundTaskSchema = z.object({
  task_id: z.string().describe('The unique task ID to terminate')
});

export class StopBackgroundTaskTool extends CoreTool<typeof stopBackgroundTaskSchema> {
  name = 'stop_background_task';
  description = 'Stop (kill) a running background task process by its task ID.';
  schema = stopBackgroundTaskSchema;

  async _call({ task_id }: z.infer<typeof stopBackgroundTaskSchema>): Promise<string> {
    const task = activeTasks.get(task_id);
    if (!task) {
      return `[ERROR] Task not found: ${task_id}`;
    }

    if (task.status !== 'running' || !task.pid) {
      return `[ERROR] Task is already in state: ${task.status}`;
    }

    try {
      process.kill(-task.pid, 'SIGTERM');
      task.status = 'stopped';
      return `[OK] Terminated background task: ${task_id}`;
    } catch (e: any) {
      try {
        process.kill(task.pid, 'SIGTERM');
        task.status = 'stopped';
        return `[OK] Terminated background task process: ${task_id}`;
      } catch (err: any) {
        return `[ERROR] Failed to terminate task: ${err.message || err}`;
      }
    }
  }
}
