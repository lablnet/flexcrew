import { describe, it, expect } from 'vitest';
import { archiveAllTargets, confirmCopy, pluralChats, filterHistory, historyCounts, restoreAllTargets, selectionTargets, sessionTabFor, type HistorySession } from './chatHistory.js';

const at = (d: number) => new Date(2026, 10, 18 - d).toISOString();
const chat = (name: string, d: number, flags: Partial<HistorySession> = {}): HistorySession => ({ name, updatedAt: at(d), ...flags });

const items = [
  chat('chat-a', 3), chat('chat-b', 1, { pinned: true }), chat('code-c', 2, { archived: true }),
  chat('design-d', 0), chat('finance-e', 5, { archived: true, pinned: true }),
];
const titleOf = (i: HistorySession) => ({ 'chat-a': 'Budget talk', 'chat-b': 'Launch plan', 'code-c': 'Refactor', 'design-d': 'Login page', 'finance-e': 'Q3 numbers' } as Record<string, string>)[i.name]!;
const filter = (over: Partial<Parameters<typeof filterHistory>[1]> = {}) => ({ status: 'all' as const, mode: 'all' as const, query: '', ...over });

describe('chat history logic', () => {
  it('maps session names to their mode tab', () => {
    expect(sessionTabFor('chat-x')).toBe('chat');
    expect(sessionTabFor('code-x')).toBe('code');
    expect(sessionTabFor('session-legacy')).toBe('code');
    expect(sessionTabFor('design-x')).toBe('design');
    expect(sessionTabFor('finance-x')).toBe('finance');
  });

  it('returns everything newest first for the default filter', () => {
    expect(filterHistory(items, filter(), titleOf).map(i => i.name)).toEqual(['design-d', 'chat-b', 'code-c', 'chat-a', 'finance-e']);
  });

  it('filters by status (pinned excludes archived pinned chats)', () => {
    expect(filterHistory(items, filter({ status: 'archived' }), titleOf).map(i => i.name)).toEqual(['code-c', 'finance-e']);
    expect(filterHistory(items, filter({ status: 'active' }), titleOf).map(i => i.name)).toEqual(['design-d', 'chat-b', 'chat-a']);
    expect(filterHistory(items, filter({ status: 'pinned' }), titleOf).map(i => i.name)).toEqual(['chat-b']);
  });

  it('filters by mode and by title or content match', () => {
    expect(filterHistory(items, filter({ mode: 'code' }), titleOf).map(i => i.name)).toEqual(['code-c']);
    expect(filterHistory(items, filter({ query: ' PLAN ' }), titleOf).map(i => i.name)).toEqual(['chat-b']);
    expect(filterHistory(items, filter({ query: 'zzz' }), titleOf, new Set(['chat-a'])).map(i => i.name)).toEqual(['chat-a']);
  });

  it('counts chats by state', () => {
    expect(historyCounts(items)).toEqual({ total: 5, active: 3, pinned: 1, archived: 2 });
  });

  it('archive-all skips archived, pinned and the open chat', () => {
    expect(archiveAllTargets(items, 'chat-a')).toEqual(['design-d']);
    expect(archiveAllTargets(items, undefined).sort()).toEqual(['chat-a', 'design-d']);
  });

  it('restore-all targets only archived chats', () => {
    expect(restoreAllTargets(items)).toEqual(['code-c', 'finance-e']);
  });

  it('selection actions skip chats they would not change', () => {
    const selected = new Set(['chat-a', 'code-c', 'chat-b']);
    expect(selectionTargets('archive', items, selected).sort()).toEqual(['chat-a', 'chat-b']);
    expect(selectionTargets('restore', items, selected)).toEqual(['code-c']);
    expect(selectionTargets('delete', items, selected).sort()).toEqual(['chat-a', 'chat-b', 'code-c']);
  });

  it('pluralises chat counts', () => {
    expect([pluralChats(0), pluralChats(1), pluralChats(2)]).toEqual(['0 chats', '1 chat', '2 chats']);
  });

  it('words each confirmation and only marks delete as destructive', () => {
    expect(confirmCopy('archive-all', 3)).toMatchObject({ title: 'Archive 3 chats?', confirmLabel: 'Archive all', destructive: false });
    expect(confirmCopy('restore-all', 1)).toMatchObject({ title: 'Restore 1 chat?', confirmLabel: 'Restore all', destructive: false });
    const del = confirmCopy('delete', 7, ['A', 'B']);
    expect(del).toMatchObject({ title: 'Delete 7 chats?', confirmLabel: 'Delete', destructive: true });
    expect(del.description.startsWith('“A”, “B” and 5 more will be permanently deleted')).toBe(true);
    expect(confirmCopy('delete', 2, ['A', 'B']).description).not.toContain('more');
  });
});
