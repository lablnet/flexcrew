import { z } from 'zod';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { getTasksDir } from '../../paths/flexcrewPaths.js';
import { activeTasks } from './activeTasks.js';
import { persistBackgroundTasks } from './taskManager.js';
import { BackgroundTask } from '../../types/task.js';

const startBackgroundTaskSchema = z.object({
  command: z.string().describe('The shell command to execute in the background')
});

export class StartBackgroundTaskTool extends CoreTool<typeof startBackgroundTaskSchema> {
  name = 'start_background_task';
  description = 'Run a shell command in the background (detached). Logs output to ~/.flexcrew/projects/<project>/tasks/<task_id>.log. Returns the task ID.';
  schema = startBackgroundTaskSchema;

  async _call({ command }: z.infer<typeof startBackgroundTaskSchema>): Promise<string> {
    const ws = this.workspace;
    const taskId = `task_${Date.now()}`;
    const logDir = getTasksDir(ws.root);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    const logFile = path.join(logDir, `${taskId}.log`);
    const logStream = fs.openSync(logFile, 'w');

    try {
      // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true, javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(command, [], {
        cwd: ws.root,
        shell: true,
        detached: true,
        stdio: ['ignore', logStream, logStream]
      });

      child.unref();

      const task: BackgroundTask = {
        id: taskId,
        command,
        pid: child.pid,
        status: 'running'
      };

      activeTasks.set(taskId, task);
      persistBackgroundTasks();

      child.on('close', (code) => {
        const t = activeTasks.get(taskId);
        if (t) {
          t.status = code === 0 ? 'completed' : 'failed';
        }
        persistBackgroundTasks();
        fs.closeSync(logStream);
      });

      return `[OK] Started background task: ${taskId} (PID: ${child.pid}). Logs are stored in ~/.flexcrew/projects/.../tasks/${taskId}.log`;
    } catch (e: any) {
      return `[ERROR] Failed to start background task: ${e.message || e}`;
    }
  }
}
