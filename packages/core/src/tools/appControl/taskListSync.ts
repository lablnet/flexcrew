import type { AppControlManager } from '../../services/appControl/AppControlManager.js';
import { activeTasks } from '../../services/tasks/activeTasks.js';
import { persistBackgroundTasks } from '../../services/tasks/taskManager.js';

const synced = new WeakSet<AppControlManager>();

/**
 * Mirror launched apps into the background-task list, so the desktop sidebar shows that an app is
 * running and offers its Stop button. Stopping the task kills the process group; the manager then
 * sees the exit and ends the session. Attached apps have no process of ours and are not listed.
 */
export function syncAppSessionsToTaskList(manager: AppControlManager): void {
  if (synced.has(manager)) return;
  synced.add(manager);
  const taskIds = new Map<string, string>();
  manager.subscribe({
    started(info) {
      if (!info.pid) return;
      // Task ids are persisted across restarts, so the start time keeps them unique.
      const taskId = `app_control_${info.startedAt}_${info.id}`;
      taskIds.set(info.id, taskId);
      activeTasks.set(taskId, { id: taskId, command: `app_control: ${info.command}`, pid: info.pid, status: 'running' });
      persistBackgroundTasks();
    },
    ended(info, reason) {
      const taskId = taskIds.get(info.id);
      if (!taskId) return;
      taskIds.delete(info.id);
      const task = activeTasks.get(taskId);
      if (task) task.status = reason === 'exited' ? 'completed' : 'stopped';
      persistBackgroundTasks();
    },
  });
}
