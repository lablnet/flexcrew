import { z } from 'zod';
import { CoreTool } from '../base.js';
import { listBackgroundTasks } from '../../services/tasks/taskManager.js';

const listBackgroundTasksSchema = z.object({});

export class ListBackgroundTasksTool extends CoreTool<typeof listBackgroundTasksSchema> {
  name = 'list_background_tasks';
  description = 'List all background tasks started in the current session, along with their statuses and commands.';
  schema = listBackgroundTasksSchema;

  async _call(): Promise<string> {
    const tasks = listBackgroundTasks();
    if (tasks.length === 0) {
      return 'No background tasks running or completed in this session.';
    }

    const lines = tasks.map(t => {
      return `ID: ${t.id} | Status: ${t.status} | Command: "${t.command}" (PID: ${t.pid || 'N/A'})`;
    });

    return `Background Tasks:\n${lines.join('\n')}`;
  }
}
