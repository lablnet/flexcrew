import { describe, it, expect } from 'vitest';
import { bucketLabel, groupByDate, partitionSessions } from './sessionGroups.js';
import { mergeSearchResults } from './sessionSearchResults.js';

const now = new Date(2026, 10, 18, 15, 0); // 18 Nov 2026, local
const at = (daysAgo: number, hour = 9) => new Date(2026, 10, 18 - daysAgo, hour).toISOString();

describe('session date groups', () => {
  it('buckets by calendar day', () => {
    expect(bucketLabel(at(0, 1), now)).toBe('Today');
    expect(bucketLabel(at(1, 23), now)).toBe('Yesterday');
    expect(bucketLabel(at(5), now)).toBe('Previous 7 days');
    expect(bucketLabel(at(20), now)).toBe('Previous 30 days');
    expect(bucketLabel(at(90), now)).toBe('Older');
    expect(bucketLabel('garbage', now)).toBe('Older');
  });
  it('orders groups and sorts newest first, omitting empty groups', () => {
    const groups = groupByDate([{ updatedAt: at(40) }, { updatedAt: at(0, 8) }, { updatedAt: at(0, 12) }], now);
    expect(groups.map(g => g.label)).toEqual(['Today', 'Older']);
    expect(groups[0]!.items[0]!.updatedAt).toBe(at(0, 12));
  });
});

describe('partitionSessions', () => {
  const at2 = (daysAgo: number, hour = 9) => new Date(2026, 10, 18 - daysAgo, hour).toISOString();
  const chat = (name: string, daysAgo: number, flags: { pinned?: boolean; archived?: boolean } = {}) => ({ name, updatedAt: at2(daysAgo), ...flags });
  const now2 = new Date(2026, 10, 18, 15, 0);

  it('puts pinned chats first (newest first) and removes them from the date groups', () => {
    const p = partitionSessions([chat('old-pin', 20, { pinned: true }), chat('today', 0), chat('new-pin', 1, { pinned: true })], undefined, now2);
    expect(p.pinned.map(c => c.name)).toEqual(['new-pin', 'old-pin']);
    expect(p.groups.flatMap(g => g.items.map(c => c.name))).toEqual(['today']);
    expect(p.archived).toEqual([]);
  });

  it('moves archived chats out of the list, even when they are also pinned', () => {
    const p = partitionSessions([chat('a', 0, { archived: true }), chat('b', 0, { pinned: true, archived: true }), chat('c', 0)], undefined, now2);
    expect(p.archived.map(c => c.name).sort()).toEqual(['a', 'b']);
    expect(p.pinned).toEqual([]);
    expect(p.groups.flatMap(g => g.items.map(c => c.name))).toEqual(['c']);
  });

  it('never hides the open chat, even if archived', () => {
    const p = partitionSessions([chat('open', 0, { archived: true }), chat('other', 0)], 'open', now2);
    expect(p.archived).toEqual([]);
    expect(p.groups.flatMap(g => g.items.map(c => c.name)).sort()).toEqual(['open', 'other']);
  });

  it('returns nothing for an empty list', () => {
    expect(partitionSessions([], undefined, now2)).toEqual({ pinned: [], groups: [], archived: [] });
  });
});

describe('mergeSearchResults', () => {
  const sessions = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
  const titleOf = (s: { name: string }) => ({ a: 'Launch plan', b: 'Budget', c: 'Notes' } as Record<string, string>)[s.name]!;

  it('matches titles case-insensitively and adds content hits that are not already title matches', () => {
    const r = mergeSearchResults(sessions, titleOf, 'launch', [{ name: 'a', snippet: '…launch…' }, { name: 'b', snippet: 'we launch soon' }]);
    expect(r.titleMatches.map(s => s.name)).toEqual(['a']);
    expect(r.contentMatches.map(m => [m.session.name, m.snippet])).toEqual([['b', 'we launch soon']]);
  });

  it('ignores hits for chats outside the current list', () => {
    const r = mergeSearchResults(sessions, titleOf, 'x', [{ name: 'elsewhere', snippet: 'x' }]);
    expect(r.contentMatches).toEqual([]);
  });

  it('returns nothing for a blank query', () => {
    expect(mergeSearchResults(sessions, titleOf, '  ', [{ name: 'a', snippet: 's' }])).toEqual({ titleMatches: [], contentMatches: [] });
  });
});
