import { useCallback, useEffect, useState } from 'react';
import type { BackgroundTask } from '@flexcrew/core/types/task.js';

/**
 * The commands the agent started in the background, and Stop for one of them. Read again every two
 * seconds while `active` (so a hidden pane polls nothing) to keep running -> completed/failed live.
 */
export function useBackgroundTasks(active = true) {
  const [tasks, setTasks] = useState<BackgroundTask[]>([]);
  const [stopping, setStopping] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTasks(await window.agentApi.listBackgroundTasks());
    } catch {
      /* the list is a convenience; the next read tries again */
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [active, refresh]);

  const stop = useCallback(async (taskId: string) => {
    setStopping(taskId);
    try {
      setTasks(await window.agentApi.stopBackgroundTask(taskId));
    } finally {
      setStopping(null);
    }
  }, []);

  const clearFinished = useCallback(async () => {
    try {
      setTasks(await window.agentApi.clearFinishedBackgroundTasks());
    } catch {
      /* the next read shows how things stand */
    }
  }, []);

  const running = tasks.filter(task => task.status === 'running').length;
  return { tasks, running, stopping, stop, clearFinished, finished: tasks.length - running };
}

export type BackgroundTasksController = ReturnType<typeof useBackgroundTasks>;

/** "Background tasks (2 running)" for the sidebar section and the docked pane. */
export function backgroundTasksTitle(running: number): string {
  return running > 0 ? `Background tasks (${running} running)` : 'Background tasks';
}
