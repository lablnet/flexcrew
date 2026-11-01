import { describe, expect, it } from 'vitest';
import { latestAgentTodos } from './agentTodos.js';

const tool = (content: string, meta = 'Update task list') => ({ role: 'tool' as const, content, meta });

describe('latestAgentTodos', () => {
  it('reads the most recent task list', () => {
    const todos = latestAgentTodos([tool('[ ] old'), { role: 'assistant' as const, content: 'x' }, tool('[x] done one\n[~] in progress\n[ ] later')]);
    expect(todos).toEqual([
      { status: 'done', text: 'done one' },
      { status: 'doing', text: 'in progress' },
      { status: 'todo', text: 'later' },
    ]);
  });
  it('ignores other tools and returns nothing without a list', () => {
    expect(latestAgentTodos([tool('[x] nope', 'Read a.ts')])).toEqual([]);
  });
});
