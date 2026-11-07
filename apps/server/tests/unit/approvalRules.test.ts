import { describe, expect, it } from 'vitest';
import { ApprovalRules, canAlwaysAllow } from '../../src/apps/runs/service/approvalRules.js';

describe('approval rules', () => {
  it('only lets file writes be remembered', () => {
    expect(canAlwaysAllow('write_file')).toBe(true);
    for (const tool of ['run_command', 'delete_file', 'remove_holding', 'mcp_anything']) expect(canAlwaysAllow(tool)).toBe(false);
  });

  it('never touches the database for a tool that cannot be remembered', async () => {
    const db = { query: () => { throw new Error('should not query'); } } as never;
    const rules = new ApprovalRules(db);
    expect(await rules.has('u', 'run_command')).toBe(false);
    await rules.add('u', 'run_command');
  });

  it('remembers an allowed tool for the user', async () => {
    const calls: unknown[][] = [];
    const db = { query: async (sql: string, params: unknown[]) => { calls.push([sql, params]); return sql.startsWith('select 1') ? [{}] : []; } } as never;
    const rules = new ApprovalRules(db);
    expect(await rules.has('u1', 'write_file')).toBe(true);
    expect(calls[0]![1]).toEqual(['u1', 'write_file']);
  });
});
