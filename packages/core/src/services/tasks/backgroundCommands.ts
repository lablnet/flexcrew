/**
 * Commands that run in the background for a chat: started there on purpose, or taken over from a
 * foreground command that was still running at its time limit. Either way the command writes to a
 * log file in the project's tasks folder, shows in the chat's task list, and when it ends by
 * itself its chat's agent is told (`services/agent/backgroundWork.ts`).
 */
import { spawn, type ChildProcess } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { protectedCommand } from '../../execution/protectedCommand.js';
import { getTasksDir } from '../../paths/flexcrewPaths.js';
import type { RunningCommand } from '../../types/execution.js';
import type { BackgroundTask } from '../../types/task.js';
import { beginBackgroundWork, endBackgroundWork } from '../agent/backgroundWork.js';
import { activeTasks, watchedTasks } from './activeTasks.js';
import { persistBackgroundTasks, readBackgroundTaskOutput } from './taskManager.js';

export interface BackgroundCommandRequest {
  command: string;
  /** The folder it runs in. */
  root: string;
  /** The chat to tell when it ends; absent where no chat is known (a one-agent host). */
  owner?: string;
}

let sequence = 0;
/** A task id that is unique even for two commands started in the same millisecond. */
function nextTaskId(): string {
  sequence = (sequence + 1) % 1000;
  return `task_${Date.now()}${sequence ? `_${sequence}` : ''}`;
}

function logFileFor(root: string, taskId: string): string {
  const dir = getTasksDir(root);
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, `${taskId}.log`);
}

/**
 * List the task, and tell its chat when it ends by itself (a task someone stopped is not news).
 *
 * @param closeLog Closes the task's log. The chat is told only once it has resolved, because the
 *   report quotes the log: read any earlier and the command's last lines can still be in flight.
 */
function track(task: BackgroundTask, child: ChildProcess, owner: string | undefined, closeLog: () => void | Promise<void>): void {
  activeTasks.set(task.id, task);
  watchedTasks.add(task.id);
  persistBackgroundTasks();
  // Tracked so its end can be told to the chat; a command does not make the chat count as working.
  if (owner) beginBackgroundWork(owner, task.id, { keepsChatBusy: false });
  child.once('close', (code) => {
    watchedTasks.delete(task.id);
    const current = activeTasks.get(task.id);
    const endedByItself = !!current && current.status === 'running';
    if (current && endedByItself) current.status = code === 0 ? 'completed' : 'failed';
    persistBackgroundTasks();
    const report = () => {
      if (!owner) return;
      endBackgroundWork(owner, task.id, endedByItself && task.root
        ? { kind: 'task', title: task.command, outcome: code === 0 ? 'finished' : 'failed', text: readBackgroundTaskOutput(task.root, task.id) }
        : undefined);
    };
    // A log that fails to close still gets its end reported, with whatever reached the file.
    void Promise.resolve().then(closeLog).catch(() => undefined).then(report);
  });
}

/** Ends a log stream and resolves once everything written to it is on disk (or it has failed). */
function endLog(log: fs.WriteStream): Promise<void> {
  return new Promise((resolve) => {
    if (log.closed) { resolve(); return; }
    log.once('close', () => resolve());
    log.end();
  });
}

/**
 * Start a command in the background. The caller must have checked its execution tier, command
 * policy and shell approval. Throws when it cannot be started.
 *
 * @param request The command, its folder and its chat
 */
export async function startBackgroundCommand(request: BackgroundCommandRequest): Promise<BackgroundTask> {
  const launch = protectedCommand(request.command, { cwd: request.root });
  const taskId = nextTaskId();
  const log = fs.openSync(logFileFor(request.root, taskId), 'w');
  try {
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(launch.executable, launch.args, { cwd: request.root, shell: false, detached: true, stdio: ['ignore', log, log] });
    await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
    child.unref();
    const task: BackgroundTask = { id: taskId, command: request.command, pid: child.pid, root: request.root, owner: request.owner, status: 'running' };
    track(task, child, request.owner, () => fs.closeSync(log));
    return task;
  } catch (error) {
    fs.closeSync(log);
    throw error;
  }
}

/**
 * Take over a foreground command that is still running: it becomes a background task. What it
 * printed so far and everything it prints from now on go to the task's log.
 *
 * @param request The command, its folder and its chat
 * @param running The live process and its output so far
 */
export function adoptRunningCommand(request: BackgroundCommandRequest, running: RunningCommand): BackgroundTask {
  const taskId = nextTaskId();
  const log = fs.createWriteStream(logFileFor(request.root, taskId), { flags: 'w' });
  // A log that cannot be written must not take the command, or the app, down with it.
  log.on('error', () => undefined);
  log.write(running.stdout);
  if (running.stderr) log.write(running.stderr);
  running.child.stdout?.pipe(log, { end: false });
  running.child.stderr?.pipe(log, { end: false });
  const task: BackgroundTask = { id: taskId, command: request.command, pid: running.child.pid, root: request.root, owner: request.owner, status: 'running' };
  track(task, running.child, request.owner, () => endLog(log));
  return task;
}
