import { z } from 'zod';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

interface BackgroundTask {
  id: string;
  command: string;
  pid?: number;
  status: 'running' | 'completed' | 'failed' | 'stopped';
}

const activeTasks = new Map<string, BackgroundTask>();

const startBackgroundTaskSchema = z.object({
  command: z.string().describe('The shell command to execute in the background')
});

export class StartBackgroundTaskTool extends CoreTool<typeof startBackgroundTaskSchema> {
  name = 'start_background_task';
  description = 'Run a shell command in the background (detached). Logs output to .agentbuild/tasks/<task_id>.log. Returns the task ID.';
  schema = startBackgroundTaskSchema;

  async _call({ command }: z.infer<typeof startBackgroundTaskSchema>): Promise<string> {
    const ws = this.workspace;
    const taskId = `task_${Date.now()}`;
    const logDir = path.join(ws.root, '.agentbuild', 'tasks');
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    const logFile = path.join(logDir, `${taskId}.log`);
    const logStream = fs.openSync(logFile, 'w');

    try {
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

      child.on('close', (code) => {
        const t = activeTasks.get(taskId);
        if (t) {
          t.status = code === 0 ? 'completed' : 'failed';
        }
        fs.closeSync(logStream);
      });

      return `[OK] Started background task: ${taskId} (PID: ${child.pid}). Logs are stored in .agentbuild/tasks/${taskId}.log`;
    } catch (e: any) {
      return `[ERROR] Failed to start background task: ${e.message || e}`;
    }
  }
}

const listBackgroundTasksSchema = z.object({});

export class ListBackgroundTasksTool extends CoreTool<typeof listBackgroundTasksSchema> {
  name = 'list_background_tasks';
  description = 'List all background tasks started in the current session, along with their statuses and commands.';
  schema = listBackgroundTasksSchema;

  async _call(): Promise<string> {
    if (activeTasks.size === 0) {
      return 'No background tasks running or completed in this session.';
    }

    const lines = Array.from(activeTasks.values()).map(t => {
      return `ID: ${t.id} | Status: ${t.status} | Command: "${t.command}" (PID: ${t.pid || 'N/A'})`;
    });

    return `Background Tasks:\n${lines.join('\n')}`;
  }
}

const getBackgroundTaskOutputSchema = z.object({
  task_id: z.string().describe('The unique task ID of the background task'),
  lines_count: z.number().optional().describe('Number of lines to read from the tail of the log file, defaults to 50')
});

export class GetBackgroundTaskOutputTool extends CoreTool<typeof getBackgroundTaskOutputSchema> {
  name = 'get_background_task_output';
  description = 'Read the recent log output (stdout/stderr) for a running or completed background task by its ID.';
  schema = getBackgroundTaskOutputSchema;

  async _call({ task_id, lines_count = 50 }: z.infer<typeof getBackgroundTaskOutputSchema>): Promise<string> {
    const ws = this.workspace;
    const logFile = path.join(ws.root, '.agentbuild', 'tasks', `${task_id}.log`);
    if (!fs.existsSync(logFile)) {
      return `[ERROR] Log file not found for task: ${task_id}`;
    }

    try {
      const content = fs.readFileSync(logFile, { encoding: 'utf-8' });
      const lines = content.split('\n');
      const tail = lines.slice(-lines_count).join('\n');
      return `Last ${lines_count} lines of logs for task ${task_id}:\n${tail}`;
    } catch (e: any) {
      return `[ERROR] Failed to read logs: ${e.message || e}`;
    }
  }
}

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
      process.kill(-task.pid, 'SIGTERM'); // Terminate the process group
      task.status = 'stopped';
      return `[OK] Terminated background task: ${task_id}`;
    } catch (e: any) {
      // Fallback to normal process kill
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

export const startBackgroundTaskTool = new StartBackgroundTaskTool();
export const listBackgroundTasksTool = new ListBackgroundTasksTool();
export const getBackgroundTaskOutputTool = new GetBackgroundTaskOutputTool();
export const stopBackgroundTaskTool = new StopBackgroundTaskTool();

export const TASK_TOOLS = [
  startBackgroundTaskTool,
  listBackgroundTasksTool,
  getBackgroundTaskOutputTool,
  stopBackgroundTaskTool
];
