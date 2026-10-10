import { describe, expect, it } from 'vitest';
import { branchRow, ruleRow } from './projectHousekeeping.js';

describe('ruleRow', () => {
  it('says in words what each kind of rule does', () => {
    expect(ruleRow({ id: '1', kind: 'read-only', type: 'shell', pattern: 'git status' })).toMatchObject({ effect: 'Always allowed while it only reads', subject: 'git status', tone: 'allow' });
    expect(ruleRow({ id: '2', kind: 'allow', type: 'shell', pattern: 'pnpm test' })).toMatchObject({ effect: 'Always allowed (commands)', subject: 'pnpm test' });
    expect(ruleRow({ id: '3', kind: 'allow', type: 'file_write', pattern: '' })).toMatchObject({ effect: 'Always allowed', subject: 'All file changes' });
    expect(ruleRow({ id: '4', kind: 'deny', type: 'shell', pattern: 'rm -rf' })).toMatchObject({ effect: 'Never allowed (commands)', tone: 'deny' });
    expect(ruleRow({ id: '5', kind: 'allow', type: 'web_browser', pattern: '' }).subject).toBe('All web browser');
  });
});

describe('branchRow', () => {
  const branch = (unpushed: string[], uncommitted: string[]) => ({ id: 'sub-1', branch: 'flexcrew/x', path: '/repo/.flexcrew/worktrees/sub-1', createdAt: '', work: { unpushed, uncommitted } });
  it('says what a branch holds', () => {
    expect(branchRow(branch(['a1 one'], [])).holds).toBe('Work that is only here: 1 commit');
    expect(branchRow(branch(['a', 'b'], ['x.ts'])).holds).toBe('Work that is only here: 2 commits and 1 uncommitted file');
    expect(branchRow(branch([], [])).holds).toBe('Holds no work');
  });
});
