import { ListTodo, X } from 'lucide-react';
import { backgroundTasksTitle, useBackgroundTasks } from '../../hooks/useBackgroundTasks.js';
import { BackgroundTaskList } from '../workspace/sidebar/BackgroundTasksSection.js';
import { useDevServers } from '../../hooks/useDevServers.js';
import { DevServerList } from './DevServerList.js';
import { PaneWindowButton } from './PaneWindowButton.js';

/** Commands the agent started in the background, as a pane in the dock. Polls only while it is in front. */
export function TasksPane({ visible, onClose, onPopOut, onDockBack }: { visible: boolean; onClose: () => void; onPopOut?: () => void; onDockBack?: () => void }) {
  const { tasks, running, stopping, stop, clearFinished, finished, error: tasksError } = useBackgroundTasks(visible);
  const devServers = useDevServers(visible);
  return (
    <section aria-label="Tasks" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <div className="pane-header flex min-h-14 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2 border-b border-white/[0.08] bg-surface-elevated px-4">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><ListTodo size={17} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm font-semibold text-white">Tasks</h2>
          <p className="m-0 mt-0.5 truncate text-[11px] text-subtle">{backgroundTasksTitle(running)}</p>
        </div>
        {finished > 0 && <button type="button" onClick={() => void clearFinished()} title="Remove the tasks that are no longer running from this list" className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-2xs text-white transition hover:bg-white/[0.1]">Clear finished</button>}
        <PaneWindowButton label="tasks" onPopOut={onPopOut} onDockBack={onDockBack} />
        <button type="button" onClick={onClose} aria-label="Close tasks" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </div>
      {(tasksError || devServers.error) && <p role="alert" className="m-0 border-b border-amber-400/20 bg-amber-400/5 px-4 py-2 text-2xs text-amber-300">{tasksError ?? devServers.error}</p>}
      {tasks.length === 0 && devServers.servers.length === 0
        ? <p className="m-0 p-4 text-center text-xs text-subtle">No background tasks. Commands and dev servers the agent starts appear here.</p>
        : (
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
            {devServers.servers.length > 0 && <DevServerList servers={devServers.servers} stopping={devServers.stopping} stop={name => void devServers.stop(name)} />}
            {tasks.length > 0 && <BackgroundTaskList tasks={tasks} stopping={stopping} stop={stop} className="space-y-1.5" />}
          </div>
        )}
    </section>
  );
}
