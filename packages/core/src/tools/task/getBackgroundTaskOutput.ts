import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { getTasksDir } from '../../paths/flexcrewPaths.js';

const getBackgroundTaskOutputSchema = z.object({
  task_id: z.string().describe('The unique task ID of the background task'),
  lines_count: z.number().optional().describe('Number of lines to read from the tail of the log file, defaults to 50')
});

export class GetBackgroundTaskOutputTool extends CoreTool<typeof getBackgroundTaskOutputSchema> {
  name = 'get_background_task_output';
  description = 'Read the recent log output (stdout/stderr) for a running or completed background task by its ID.';
  schema = getBackgroundTaskOutputSchema;

  async _call({ task_id, lines_count = 50 }: z.infer<typeof getBackgroundTaskOutputSchema>): Promise<string> {
    if (!/^[A-Za-z0-9_-]+$/.test(task_id)) {
      return `[DENIED] Invalid task_id: ${task_id}`;
    }
    const ws = this.workspace;
    const tasksDir = path.resolve(getTasksDir(ws.root));
    const logFile = path.resolve(tasksDir, `${task_id}.log`);
    if (!logFile.startsWith(tasksDir + path.sep)) {
      return `[DENIED] Invalid task_id path: ${task_id}`;
    }
    if (!fs.existsSync(logFile)) {
      return `[ERROR] Log file not found for task: ${task_id}`;
    }

    try {
      const content = fs.readFileSync(logFile, { encoding: 'utf-8' });
      const lines = content.split('\n');
      const tail = lines.slice(-lines_count).join('\n');
      return `Last ${lines_count} lines of logs for task ${task_id}:\n${tail}`;
    } catch (e: unknown) {
      return `[ERROR] Failed to read logs: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
}
