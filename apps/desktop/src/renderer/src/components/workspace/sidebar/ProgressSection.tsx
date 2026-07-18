import { Circle, CircleCheck, Loader2 } from 'lucide-react';
import type { TaskTodo } from '@flexcrew/core/types/taskTodo.js';
import { cn } from '@lablnet/ui';
import { CollapsibleSection } from './CollapsibleSection.js';

function TodoStatusIcon({ status }: { status: TaskTodo['status'] }) {
  if (status === 'completed') {
    return <CircleCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
  }
  if (status === 'in_progress') {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 text-brand-lighter animate-spin" />;
  }
  if (status === 'cancelled') {
    return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 line-through" />;
  }
  return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />;
}

interface TodoListProps {
  todos: TaskTodo[];
  /** The list scrolls on its own in the sidebar; a docked pane scrolls as a whole. */
  className?: string;
}

/** The agent's steps with their status. Shared by the sidebar section and the docked Plan pane. */
export function TodoList({ todos, className = 'max-h-56 overflow-y-auto space-y-1.5 pr-0.5' }: TodoListProps) {
  return (
    <div className={className}>
      {todos.length === 0 ? (
        <p className="text-micro text-muted-foreground text-center py-2 m-0">
          No active plan. Steps appear here when the agent creates a todo list.
        </p>
      ) : (
        todos.map((todo) => (
          <div
            key={todo.id}
            className={cn(
              'flex items-start gap-2 px-1 py-1',
              todo.status === 'completed' && 'opacity-70',
              todo.status === 'cancelled' && 'opacity-50'
            )}
          >
            <TodoStatusIcon status={todo.status} />
            <p
              className={cn(
                'min-w-0 flex-1 text-micro m-0 leading-snug break-words',
                todo.status === 'completed' && 'text-muted-foreground line-through',
                todo.status === 'cancelled' && 'text-muted-foreground line-through',
                todo.status === 'in_progress' && 'text-white',
                todo.status === 'pending' && 'text-white/80'
              )}
            >
              {todo.content}
            </p>
          </div>
        ))
      )}
    </div>
  );
}

/** "Progress (2/5)" for the title of the sidebar section and the docked pane. */
export function progressTitle(todos: TaskTodo[]): string {
  const completed = todos.filter((t) => t.status === 'completed').length;
  return todos.length > 0 ? `Progress (${completed}/${todos.length})` : 'Progress';
}

interface ProgressSectionProps {
  todos: TaskTodo[];
  /** Move the list into the dock beside the chat. */
  onDock?: () => void;
}

export function ProgressSection({ todos, onDock }: ProgressSectionProps) {
  return (
    <CollapsibleSection title={progressTitle(todos)}>
      <TodoList todos={todos} />
      {onDock && (
        <button type="button" onClick={onDock} aria-label="Dock plan beside chat" title="Keep the plan open beside the chat"
          className="mt-1 w-full cursor-pointer rounded-lg border-0 bg-transparent py-1.5 text-micro font-medium text-brand-lighter transition hover:bg-white/[0.06]">
          Dock beside chat
        </button>
      )}
    </CollapsibleSection>
  );
}
