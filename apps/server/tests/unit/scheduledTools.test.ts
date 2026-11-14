import { describe, expect, it } from 'vitest';
import { scheduledRunTools } from '../../src/apps/schedules/service/scheduleSupervisor.js';

describe('scheduledRunTools', () => {
  const tools = scheduledRunTools({ query: async () => [] } as never, 'u', new AbortController().signal);
  const names = tools.map((t) => t.tool.name);
  it('offers only reading tools', () => {
    for (const forbidden of ['save_memory', 'delete_memory', 'update_todos', 'ask_multiple_choice']) expect(names).not.toContain(forbidden);
    expect(names).toEqual(expect.arrayContaining(['read_memory', 'web_search']));
  });
  it('has no tool that needs approval and no connector tools', () => {
    expect(tools.every((t) => !t.approval)).toBe(true);
    expect(names.some((n) => n.startsWith('mcp_'))).toBe(false);
  });
});
