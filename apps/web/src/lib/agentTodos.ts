import type { ChatMessage } from '@flexcrew/ui';

export interface AgentTodo { text: string; status: 'todo' | 'doing' | 'done' }

/** The label the server gives an `update_todos` call (`describe` in userTools.ts). */
export const TODO_TOOL_LABEL = 'Update task list';

const MARKS: Record<string, AgentTodo['status']> = { x: 'done', '~': 'doing', ' ': 'todo' };

/** Reads the agent's most recent task list from the conversation: one `[x]`, `[~]` or `[ ]` line per item. */
export function latestAgentTodos(messages: ReadonlyArray<Pick<ChatMessage, 'role' | 'content' | 'meta'>>): AgentTodo[] {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i]!;
    if (message.role !== 'tool' || message.meta !== TODO_TOOL_LABEL) continue;
    const todos: AgentTodo[] = [];
    for (const line of message.content.split('\n')) {
      const match = /^\[([x~ ])\] (.+)$/.exec(line);
      if (match) todos.push({ status: MARKS[match[1]!]!, text: match[2]! });
    }
    return todos;
  }
  return [];
}
