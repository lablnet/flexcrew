import type { TaskTodo, TaskTodoStatus } from '../../types/taskTodo.js';

let sessionTodos: TaskTodo[] = [];

export function getSessionTodos(): TaskTodo[] {
  return [...sessionTodos];
}

export function clearSessionTodos(): void {
  sessionTodos = [];
}

export function setSessionTodos(todos: TaskTodo[]): void {
  sessionTodos = todos;
}

function stripCodeFence(raw: string): string {
  return raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
}

/** Parse plan_task JSON array into pending todos. */
export function todosFromPlanJson(raw: string): TaskTodo[] {
  try {
    const arr = JSON.parse(stripCodeFence(raw));
    if (!Array.isArray(arr)) return [];
    return arr
      .map((item: unknown, i: number) => {
        if (!item || typeof item !== 'object') return null;
        const row = item as Record<string, unknown>;
        const content =
          typeof row.task === 'string'
            ? row.task
            : typeof row.content === 'string'
              ? row.content
              : '';
        if (!content) return null;
        return { id: `todo-${i + 1}`, content, status: 'pending' as TaskTodoStatus };
      })
      .filter((t): t is TaskTodo => t !== null);
  } catch {
    return [];
  }
}

export interface TodoUpdateInput {
  id?: string;
  content: string;
  status: TaskTodoStatus;
}

/** Apply todo updates from the update_todos tool (merge by id or content). */
export function applyTodoUpdates(updates: TodoUpdateInput[], merge = true): TaskTodo[] {
  if (!merge) {
    sessionTodos = updates.map((u, i) => ({
      id: u.id ?? `todo-${i + 1}`,
      content: u.content,
      status: u.status,
    }));
    return getSessionTodos();
  }

  for (const u of updates) {
    const existing = u.id
      ? sessionTodos.find((t) => t.id === u.id)
      : sessionTodos.find((t) => t.content === u.content);
    if (existing) {
      existing.status = u.status;
      if (u.content) existing.content = u.content;
    } else {
      sessionTodos.push({
        id: u.id ?? `todo-${sessionTodos.length + 1}`,
        content: u.content,
        status: u.status,
      });
    }
  }
  return getSessionTodos();
}