import { Circle, CircleCheck, Loader2 } from 'lucide-react';
import type { TaskTodo } from '@agentbuild/core/types/taskTodo.js';
import { cn } from '@lablnet/ui';
import { CollapsibleSection } from './CollapsibleSection.js';

function TodoStatusIcon({ status }: { status: TaskTodo['status'] }) {
  if (status === 'completed') {
    return <CircleCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />;
  }
  if (status === 'in_progress') {
    return <Loader2 className="h-3.5 w-3.5 shrink-0 text-[#a5b4fc] animate-spin" />;
  }
  if (status === 'cancelled') {
    return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40 line-through" />;
  }
  return <Circle className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />;
}

interface ProgressSectionProps {
  todos: TaskTodo[];
}

export function ProgressSection({ todos }: ProgressSectionProps) {
  const completed = todos.filter((t) => t.status === 'completed').length;

  return (
    <CollapsibleSection
      title={todos.length > 0 ? `Progress (${completed}/${todos.length})` : 'Progress'}
    >
      <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
        {todos.length === 0 ? (
          <p className="text-[11px] text-muted-foreground text-center py-2 m-0">
            No active plan. Steps appear here when the agent creates a todo list.
          </p>
        ) : (
          todos.map((todo) => (
            <div
              key={todo.id}
              className={cn(
                'flex items-start gap-2 rounded-lg px-2.5 py-2 border bg-white/[0.03] border-white/[0.08]',
                todo.status === 'completed' && 'opacity-70',
                todo.status === 'cancelled' && 'opacity-50'
              )}
            >
              <TodoStatusIcon status={todo.status} />
              <p
                className={cn(
                  'min-w-0 flex-1 text-[11px] m-0 leading-snug break-words',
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
    </CollapsibleSection>
  );
}