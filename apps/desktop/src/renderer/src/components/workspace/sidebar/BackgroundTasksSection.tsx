import { useState } from 'react';
import { Square, CircleDot, CircleCheck, CircleX, Loader2 } from 'lucide-react';
import type { BackgroundTask } from '@flexcrew/core/types/task.js';
import { cn } from '@lablnet/ui';
import { CollapsibleSection } from './CollapsibleSection.js';
import { useDevServerLogs } from '../../../hooks/useDevServerLogs.js';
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

const readTaskOutput = (id: string) => window.agentApi.backgroundTaskOutput(id);

function TaskRow({ task, stopping, stop }: { task: BackgroundTask; stopping: boolean; stop: BackgroundTasksController['stop'] }) {
  const isRunning = task.status === 'running';
  const [showOutput, setShowOutput] = useState(false);
  const output = useDevServerLogs(task.id, showOutput, readTaskOutput);
  return (
    <div className={cn('rounded-lg px-2.5 py-2 bg-white/[0.03]', !isRunning && 'opacity-70')}>
      <div className="flex items-center gap-2">
        <StatusIcon status={task.status} />
        <div className="min-w-0 flex-1">
          <p className="text-micro text-white m-0 truncate font-mono" title={task.command}>{task.command}</p>
          <p className="text-3xs text-muted-foreground m-0 capitalize">{task.status}{task.pid ? ` · PID ${task.pid}` : ''}</p>
        </div>
        <button type="button" aria-expanded={showOutput} aria-label={`${showOutput ? 'Hide' : 'Show'} output of ${task.command}`} onClick={() => setShowOutput(value => !value)}
          className="shrink-0 cursor-pointer rounded-md border-0 bg-white/[0.06] px-2 py-1 text-2xs font-medium text-white transition hover:bg-white/[0.12]">{showOutput ? 'Hide output' : 'Output'}</button>
        {isRunning && (
          <button type="button" onClick={() => void stop(task.id)} disabled={stopping} title="Stop task"
            className="shrink-0 flex items-center gap-1 rounded-md px-2 py-1 text-2xs font-medium border-0 cursor-pointer bg-red-500/15 text-red-300 hover:bg-red-500/25 transition disabled:opacity-60">
            {stopping ? <Loader2 className="h-3 w-3 animate-spin" /> : <Square className="h-3 w-3" />}
            Stop
          </button>
        )}
      </div>
      {showOutput && <pre aria-label={`Output of ${task.command}`} className="m-0 mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface-code p-2 font-mono text-2xs text-subtle">{output || 'No output yet.'}</pre>}
    </div>
  );
}

/** The tasks with their status and a Stop button on running ones. Shared by the sidebar section and the docked pane. */
export function BackgroundTaskList({ tasks, stopping, stop, className = 'max-h-56 overflow-y-auto space-y-1.5 pr-0.5' }: Pick<BackgroundTasksController, 'tasks' | 'stopping' | 'stop'> & { className?: string }) {
  return (
    <div className={className}>
      {tasks.map(task => <TaskRow key={task.id} task={task} stopping={stopping === task.id} stop={stop} />)}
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
