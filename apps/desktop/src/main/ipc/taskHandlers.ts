import { type IpcMainInvokeEvent } from 'electron';
import {
  listBackgroundTasks,
  stopBackgroundTaskById,
} from '@flexcrew/core/tools/task/taskManager.js';
import {
  saveScheduledTask,
  removeScheduledTask,
  runScheduleById,
  getScheduleRuns,
  viewScheduleRunById,
  clearViewingScheduleRun,
  getCurrentState,
} from '../agentHost.js';
import type { ScheduleInput } from '../../shared/types/workspace.js';

export function registerTaskAndScheduleHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  // Background task management
  handle('tasks:list', () => listBackgroundTasks());

  handle('tasks:stop', (_e, taskId: string) => {
    stopBackgroundTaskById(taskId);
    return listBackgroundTasks();
  });

  // Schedule task management
  handle('agent:save-schedule', async (_e, input: ScheduleInput) => {
    return saveScheduledTask(input);
  });

  handle('agent:delete-schedule', async (_e, id: string) => {
    return removeScheduledTask(id);
  });

  handle('agent:run-schedule', async (_e, id: string) => {
    return runScheduleById(id);
  });

  handle('agent:get-schedule-runs', (_e, scheduleId: string) => {
    return getScheduleRuns(scheduleId);
  });

  handle('agent:view-schedule-run', async (_e, runId: string) => {
    return viewScheduleRunById(runId);
  });

  handle('agent:clear-viewing-schedule-run', () => {
    clearViewingScheduleRun();
    return getCurrentState();
  });
}
