import { ListChecks, X } from 'lucide-react';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import { TodoList, progressTitle } from '../workspace/sidebar/ProgressSection.js';
import { PaneHeader, PaneIcon } from './PaneFrame.js';
import { PaneWindowButton } from './PaneWindowButton.js';

/** The agent's steps for this chat, as a pane in the dock. Read-only: the agent owns the list. */
export function PlanPane({ todos, onClose, onPopOut, onDockBack }: { todos: TaskTodo[]; onClose: () => void; onPopOut?: () => void; onDockBack?: () => void }) {
  return (
    <section aria-label="Plan" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <PaneHeader>
        <PaneIcon><ListChecks size={17} /></PaneIcon>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm font-semibold text-white">Plan</h2>
          <p className="m-0 mt-0.5 truncate text-[11px] text-subtle">{progressTitle(todos)}</p>
        </div>
        <PaneWindowButton label="plan" onPopOut={onPopOut} onDockBack={onDockBack} />
        <button type="button" onClick={onClose} aria-label="Close plan" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </PaneHeader>
      <TodoList todos={todos} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3" />
    </section>
  );
}
