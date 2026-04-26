import * as fs from 'fs';
import { activeTasks } from './activeTasks.js';
import { BackgroundTask } from '../../types/task.js';
import { getBackgroundTasksFile } from '../../paths/agentbuildPaths.js';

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
    const data = JSON.stringify(Array.from(activeTasks.values()), null, 2);
    fs.writeFileSync(getBackgroundTasksFile(), data, 'utf-8');
  } catch {
    /* persistence is best-effort */
  }
}

/**
 * Load persisted tasks from disk and reconcile their status against live PIDs.
 * Call once on app/process startup so still-running detached tasks reappear.
 */
export function loadPersistedBackgroundTasks(): void {
  let parsed: BackgroundTask[];
  try {
    const file = getBackgroundTasksFile();
    if (!fs.existsSync(file)) return;
    parsed = JSON.parse(fs.readFileSync(file, 'utf-8')) as BackgroundTask[];
  } catch {
    return;
  }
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

/** List all background tasks, reconciling running ones against live PIDs. */
export function listBackgroundTasks(): BackgroundTask[] {
  let changed = false;
  for (const task of activeTasks.values()) {
    if (task.status === 'running' && !isPidAlive(task.pid)) {
      task.status = 'stopped';
      changed = true;
    }
  }
  if (changed) persistBackgroundTasks();
  return Array.from(activeTasks.values());
}

/** Stop (kill) a running background task by id. Shared by the agent tool and the desktop UI. */
export function stopBackgroundTaskById(taskId: string): { ok: boolean; message: string } {
  const task = activeTasks.get(taskId);
  if (!task) {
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
