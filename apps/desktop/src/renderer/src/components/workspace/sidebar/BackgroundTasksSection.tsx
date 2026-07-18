import { Square, CircleDot, CircleCheck, CircleX, Loader2 } from 'lucide-react';
import type { BackgroundTask } from '@flexcrew/core/types/task.js';
import { cn } from '@lablnet/ui';
import { CollapsibleSection } from './CollapsibleSection.js';
import { backgroundTasksTitle, useBackgroundTasks, type BackgroundTasksController } from '../../../hooks/useBackgroundTasks.js';

function StatusIcon({ status }: { status: BackgroundTask['status'] }) {
  switch (status) {
    case 'running':
      return <CircleDot className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
    case 'completed':
      return <CircleCheck className="h-3.5 w-3.5 shrink-0 text-brand-lighter" />;
    case 'failed':
      return <CircleX className="h-3.5 w-3.5 shrink-0 text-red-400" />;
    case 'stopped':
      return <Square className="h-3.5 w-3.5 shrink-0 text-muted-foreground/60" />;
  }
}

/** The tasks with their status and a Stop button on running ones. Shared by the sidebar section and the docked pane. */
export function BackgroundTaskList({ tasks, stopping, stop, className = 'max-h-56 overflow-y-auto space-y-1.5 pr-0.5' }: Pick<BackgroundTasksController, 'tasks' | 'stopping' | 'stop'> & { className?: string }) {
  return (
    <div className={className}>
      {tasks.map((task) => {
        const isRunning = task.status === 'running';
        return (
          <div
            key={task.id}
            className={cn(
              'flex items-center gap-2 rounded-lg px-2.5 py-2 bg-white/[0.03]',
              !isRunning && 'opacity-70',
            )}
          >
            <StatusIcon status={task.status} />
            <div className="min-w-0 flex-1">
              <p className="text-micro text-white m-0 truncate font-mono" title={task.command}>
                {task.command}
              </p>
              <p className="text-3xs text-muted-foreground m-0 capitalize">
                {task.status}{task.pid ? ` · PID ${task.pid}` : ''}
              </p>
            </div>
            {isRunning && (
              <button
                type="button"
                onClick={() => void stop(task.id)}
                disabled={stopping === task.id}
                title="Stop task"
                className="shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium border-0 cursor-pointer bg-red-500/15 text-red-300 hover:bg-red-500/25 transition disabled:opacity-50"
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
  );
}

export function BackgroundTasksSection({ onDock }: { onDock?: () => void }) {
  const { tasks, running, stopping, stop } = useBackgroundTasks();

  // Hide the section entirely when nothing has ever run.
  if (tasks.length === 0) return null;

  return (
    <CollapsibleSection title={backgroundTasksTitle(running)}>
      <BackgroundTaskList tasks={tasks} stopping={stopping} stop={stop} />
      {onDock && (
        <button type="button" onClick={onDock} aria-label="Dock tasks beside chat" title="Keep the background tasks open beside the chat"
          className="mt-1 w-full cursor-pointer rounded-lg border-0 bg-transparent py-1.5 text-micro font-medium text-brand-lighter transition hover:bg-white/[0.06]">
          Dock beside chat
        </button>
      )}
    </CollapsibleSection>
  );
}
