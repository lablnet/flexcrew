import { activeTasks } from './activeTasks.js';
import { BackgroundTask } from '../../types/task.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getBackgroundTasksFile, getTasksDir } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../../services/workspace/jsonFileStore.js';

/** True if a process with this pid is currently alive. */
function isPidAlive(pid?: number): boolean {
  if (!pid) return false;
  try {
    // Signal 0 performs error checking without actually sending a signal.
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Write the current task index to disk so it survives app restarts. */
export function persistBackgroundTasks(): void {
  try {
    writeJsonFile(getBackgroundTasksFile(), Array.from(activeTasks.values()));
  } catch {
    /* persistence is best-effort */
  }
}

/**
 * Load persisted tasks from disk and reconcile their status against live PIDs.
 * Call once on app/process startup so still-running detached tasks reappear.
 */
export function loadPersistedBackgroundTasks(): void {
  const parsed = readJsonFile<BackgroundTask[]>(getBackgroundTasksFile(), []);
  if (!Array.isArray(parsed)) return;

  for (const task of parsed) {
    if (activeTasks.has(task.id)) continue;
    if (task.status === 'running') {
      // The process may have died while the app was closed — verify.
      task.status = isPidAlive(task.pid) ? 'running' : 'stopped';
    }
    activeTasks.set(task.id, task);
  }
  persistBackgroundTasks();
}

/** A task a caller scoped to `root` may see: started in that folder, or without a recorded folder (older tasks, app sessions). */
const inScope = (task: BackgroundTask, root?: string): boolean => root === undefined || task.root === undefined || task.root === root;

/** List all background tasks (those of `root` when given), reconciling running ones against live PIDs. */
export function listBackgroundTasks(root?: string): BackgroundTask[] {
  let changed = false;
  for (const task of activeTasks.values()) {
    if (task.status === 'running' && !isPidAlive(task.pid)) {
      task.status = 'stopped';
      changed = true;
    }
  }
  if (changed) persistBackgroundTasks();
  return Array.from(activeTasks.values()).filter(task => inScope(task, root));
}

/** Stop (kill) a running background task by id. Shared by the agent tool and the desktop UI. */
export function stopBackgroundTaskById(taskId: string, root?: string): { ok: boolean; message: string } {
  const task = activeTasks.get(taskId);
  // A task of another folder looks exactly like a missing one.
  if (!task || !inScope(task, root)) {
    return { ok: false, message: `Task not found: ${taskId}` };
  }
  if (task.status !== 'running' || !task.pid) {
    return { ok: false, message: `Task is already in state: ${task.status}` };
  }
  try {
    // Kill the whole process group (detached tasks are spawned as group leaders).
    process.kill(-task.pid, 'SIGTERM');
    task.status = 'stopped';
    persistBackgroundTasks();
    return { ok: true, message: `Terminated background task: ${taskId}` };
  } catch {
    try {
      process.kill(task.pid, 'SIGTERM');
      task.status = 'stopped';
      persistBackgroundTasks();
      return { ok: true, message: `Terminated background task process: ${taskId}` };
    } catch (err: any) {
      return { ok: false, message: `Failed to terminate task: ${err.message || err}` };
    }
  }
}

export const TASK_OUTPUT_MAX_CHARS = 20_000;

/**
 * The end of a background task's log, for the user to read. Only a task this host knows can be
 * read (the id is never used as a path on its own), the file must be a regular file inside the
 * project's tasks folder, and at most `TASK_OUTPUT_MAX_CHARS` come back. Empty when there is none.
 */
export function readBackgroundTaskOutput(projectRoot: string, taskId: string, maxChars: number = TASK_OUTPUT_MAX_CHARS): string {
  if (!activeTasks.has(taskId) || !inScope(activeTasks.get(taskId)!, projectRoot) || !/^[A-Za-z0-9._-]{1,100}$/.test(taskId) || taskId.includes('..')) return '';
  try {
    const file = path.join(getTasksDir(projectRoot), `${taskId}.log`);
    const stat = fs.lstatSync(file);
    if (!stat.isFile()) return '';
    const length = Math.min(stat.size, maxChars);
    const fd = fs.openSync(file, 'r');
    try {
      const buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, stat.size - length);
      return buffer.toString('utf8');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return '';
  }
}

/** Forget the tasks that are no longer running (their logs stay on disk). Returns the tasks that are left. */
export function clearFinishedBackgroundTasks(root?: string): BackgroundTask[] {
  listBackgroundTasks();
  for (const [id, task] of [...activeTasks]) if (task.status !== 'running' && inScope(task, root)) activeTasks.delete(id);
  persistBackgroundTasks();
  return listBackgroundTasks(root);
}
