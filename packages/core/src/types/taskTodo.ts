/** Status of a task step shown in the desktop Progress panel. */
export type TaskTodoStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export interface TaskTodo {
  id: string;
  content: string;
  status: TaskTodoStatus;
}