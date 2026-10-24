import { useCallback, useEffect, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useLatestRequest } from './useLatestRequest.js';
import type { BackgroundTask } from '@flexcrew/core/types/task.js';

export const readBackgroundTaskOutput = (id: string) => window.agentApi.backgroundTaskOutput(id);

/**
 * The commands the agent started in the background, and Stop for one of them. Read again every two
 * seconds while `active` (so a hidden pane polls nothing) to keep running -> completed/failed live.
 */
export function useBackgroundTasks(active = true) {
  const [tasks, setTasks] = useState<BackgroundTask[]>([]);
  const [stopping, setStopping] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  // Only the newest answer is shown: a slow poll must not undo a Stop or Clear that was answered after it.
  const requests = useLatestRequest();

  const refresh = useCallback(async () => {
    const current = requests.begin();
    try {
      const next = await window.agentApi.listBackgroundTasks();
      if (!current()) return;
      setTasks(next);
      setError(null);
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The tasks could not be listed.'));
    }
  }, [requests]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [active, refresh]);

  const stop = useCallback(async (taskId: string) => {
    const current = requests.begin();
    setStopping(taskId);
    try {
      const next = await window.agentApi.stopBackgroundTask(taskId);
      if (current()) { setTasks(next); setError(null); }
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The task could not be stopped.'));
    } finally {
      setStopping(null);
    }
  }, [requests]);

  const clearFinished = useCallback(async () => {
    const current = requests.begin();
    try {
      const next = await window.agentApi.clearFinishedBackgroundTasks();
      if (current()) { setTasks(next); setError(null); }
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The finished tasks could not be cleared.'));
    }
  }, [requests]);

  const running = tasks.filter(task => task.status === 'running').length;
  return { tasks, running, stopping, stop, clearFinished, finished: tasks.length - running, error };
}

export type BackgroundTasksController = ReturnType<typeof useBackgroundTasks>;

/** "Background tasks (2 running)" for the sidebar section and the docked pane. */
export function backgroundTasksTitle(running: number): string {
  return running > 0 ? `Background tasks (${running} running)` : 'Background tasks';
}
