import { protectedCommand, type CommandLaunch } from '../../execution/protectedCommand.js';
import { z } from 'zod';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { getTasksDir } from '../../paths/flexcrewPaths.js';
import { activeTasks } from '../../services/tasks/activeTasks.js';
import { BackgroundTask } from '../../types/task.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { beginBackgroundWork, endBackgroundWork } from '../../services/agent/backgroundWork.js';
import { persistBackgroundTasks, readBackgroundTaskOutput } from '../../services/tasks/taskManager.js';
import { owningSessionName } from '../../utils/sessionNames.js';

const startBackgroundTaskSchema = z.object({
  command: z.string().describe('The shell command to execute in the background')
});

export class StartBackgroundTaskTool extends CoreTool<typeof startBackgroundTaskSchema> {
  name = 'start_background_task';
  description = 'Run a shell command in the background (detached). Logs output to ~/.flexcrew/projects/<project>/tasks/<task_id>.log. Returns the task ID. When the command ends by itself you are told, in a message that starts with "[Background work finished]" and carries the end of its output, so do not poll it or wait for it.';
  schema = startBackgroundTaskSchema;

  async _call({ command }: z.infer<typeof startBackgroundTaskSchema>): Promise<string> {
    const ws = this.workspace;
    let launch: CommandLaunch;
    try { launch = protectedCommand(command, { cwd: ws.root }); }
    catch (error) { return `[ERROR] ${error instanceof Error ? error.message : String(error)}`; }
    const taskId = `task_${Date.now()}`;
    // The chat to tell when the command ends; a subagent's command reports to the chat it works for.
    const parent = getParentAgentContext();
    const owner = parent ? owningSessionName(parent.agent) : undefined;
    const logDir = getTasksDir(ws.root);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    const logFile = path.join(logDir, `${taskId}.log`);
    const logStream = fs.openSync(logFile, 'w');

    try {
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(launch.executable, launch.args, {
        cwd: ws.root,
        shell: false,
        detached: true,
        stdio: ['ignore', logStream, logStream]
      });

      await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      child.unref();

      const task: BackgroundTask = {
        id: taskId,
        command,
        pid: child.pid,
        root: ws.root,
        status: 'running'
      };

      activeTasks.set(taskId, task);
      persistBackgroundTasks();
      // Tracked so its end can be told to the chat; a command does not make the chat count as working.
      if (owner) beginBackgroundWork(owner, taskId, { keepsChatBusy: false });

      child.on('close', (code) => {
        const t = activeTasks.get(taskId);
        // A task the user or the agent stopped is not news; one that ended by itself is.
        const endedByItself = !!t && t.status === 'running';
        if (t && endedByItself) {
          t.status = code === 0 ? 'completed' : 'failed';
        }
        persistBackgroundTasks();
        fs.closeSync(logStream);
        // A command that was stopped ends without a report, like a stopped specialist.
        if (owner) endBackgroundWork(owner, taskId, endedByItself ? { kind: 'task', title: command, outcome: code === 0 ? 'finished' : 'failed', text: readBackgroundTaskOutput(ws.root, taskId) } : undefined);
      });

      return `[OK] Started background task: ${taskId} (PID: ${child.pid}). Logs are stored in ~/.flexcrew/projects/.../tasks/${taskId}.log`;
    } catch (e: any) {
      fs.closeSync(logStream);
      return `[ERROR] Failed to start background task: ${e.message || e}`;
    }
  }
}
