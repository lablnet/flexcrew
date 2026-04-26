import { useEffect, useState, useCallback } from 'react';
import { Square, CircleDot, CircleCheck, CircleX, Loader2 } from 'lucide-react';
import type { BackgroundTask } from '@agentbuild/core/types/task.js';
import { cn } from '@lablnet/ui';
import { CollapsibleSection } from './CollapsibleSection.js';

function StatusIcon({ status }: { status: BackgroundTask['status'] }) {
  switch (status) {
    case 'running':
      return <CircleDot className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
    case 'completed':
      return <CircleCheck className="h-3.5 w-3.5 shrink-0 text-[#a5b4fc]" />;
    case 'failed':
      return <CircleX className="h-3.5 w-3.5 shrink-0 text-red-400" />;
    case 'stopped':
      return <Square className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />;
  }
}

export function BackgroundTasksSection() {
  const [tasks, setTasks] = useState<BackgroundTask[]>([]);
  const [stopping, setStopping] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTasks(await window.agentApi.listBackgroundTasks());
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Poll while there are tasks so status (running → completed/failed) stays live.
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [refresh]);

  const handleStop = useCallback(async (taskId: string) => {
    setStopping(taskId);
    try {
      setTasks(await window.agentApi.stopBackgroundTask(taskId));
    } finally {
      setStopping(null);
    }
  }, []);

  // Hide the section entirely when nothing has ever run.
  if (tasks.length === 0) return null;

  const runningCount = tasks.filter((t) => t.status === 'running').length;

  return (
    <CollapsibleSection
      title={runningCount > 0 ? `Background tasks (${runningCount} running)` : 'Background tasks'}
    >
      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
        {tasks.map((task) => {
          const isRunning = task.status === 'running';
          return (
            <div
              key={task.id}
              className={cn(
                'flex items-center gap-2 rounded-lg px-2.5 py-2 border bg-white/[0.03] border-white/[0.08]',
                !isRunning && 'opacity-70',
              )}
            >
              <StatusIcon status={task.status} />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] text-white m-0 truncate font-mono" title={task.command}>
                  {task.command}
                </p>
                <p className="text-[9px] text-muted-foreground m-0 capitalize">
                  {task.status}{task.pid ? ` · PID ${task.pid}` : ''}
                </p>
              </div>
              {isRunning && (
                <button
                  type="button"
                  onClick={() => void handleStop(task.id)}
                  disabled={stopping === task.id}
                  title="Stop task"
                  className="shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium border-0 cursor-pointer bg-red-500/15 text-red-300 hover:bg-red-500/25 transition disabled:opacity-50"
                >
                  {stopping === task.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Square className="h-3 w-3" />
                  )}
                  Stop
                </button>
              )}
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
}
