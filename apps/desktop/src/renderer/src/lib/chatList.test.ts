import { describe, expect, it } from 'vitest';
import { buildChatList, orderFromIndex, showsChildren } from './chatList.js';

const now = new Date(2026, 0, 10, 12);
const at = (day: number) => new Date(2026, 0, day, 9).toISOString();
const chat = (name: string, day: number, flags: { pinned?: boolean; archived?: boolean } = {}) => ({ name, updatedAt: at(day), ...flags });
const options = { activeName: undefined as string | undefined, order: 'recent' as const, parentOf: () => undefined as string | undefined, titleOf: (name: string) => name, now };
const names = (rows: Array<{ session: { name: string } }>) => rows.map(row => row.session.name);

describe('buildChatList', () => {
  const items = [chat('b', 8), chat('a', 10), chat('c', 9, { pinned: true }), chat('z', 7, { archived: true })];

  it('is one plain list, newest first, with pinned and archived chats apart', () => {
    const view = buildChatList(items, options);
    expect(names(view.pinned)).toEqual(['c']);
    expect(view.sections).toHaveLength(1);
    expect(view.sections[0]!.label).toBeNull();
    expect(names(view.sections[0]!.rows)).toEqual(['a', 'b']);
    expect(view.archived.map(s => s.name)).toEqual(['z']);
  });

  it('groups by date when asked', () => {
    const view = buildChatList(items, { ...options, order: 'date' });
    expect(view.sections.map(section => [section.label, names(section.rows)])).toEqual([['Today', ['a']], ['Previous 7 days', ['b']]]);
  });

  it('sorts by title when asked', () => {
    const view = buildChatList([chat('x1', 10), chat('x2', 9), chat('x3', 8)], { ...options, order: 'name', titleOf: name => ({ x1: 'beta', x2: 'Alpha', x3: 'gamma' })[name]! });
    expect(names(view.sections[0]!.rows)).toEqual(['x2', 'x1', 'x3']);
  });

  it('lists chats under their projects, in the projects\' order, when projects are given', () => {
    const keys: Record<string, string> = { a: 'p2', b: 'p1', d: 'p2', c: 'p1' };
    const projects = { groups: [{ key: 'p1', name: 'shop', detail: '/work/shop' }, { key: 'p2', name: 'blog' }, { key: 'p3', name: 'empty' }], keyOf: (name: string) => keys[name]! };
    const view = buildChatList([...items, chat('d', 6)], { ...options, projects });
    expect(view.sections.map(section => [section.label, section.detail, names(section.rows)])).toEqual([['shop', '/work/shop', ['b']], ['blog', undefined, ['a', 'd']]]);
    expect(names(view.pinned)).toEqual(['c']);
    expect(buildChatList(items, { ...options, order: 'date', projects }).sections.map(section => section.label)).toEqual(['Today', 'Previous 7 days']);
  });

  it('has no section when nothing is unpinned', () => {
    expect(buildChatList([chat('c', 9, { pinned: true })], options).sections).toEqual([]);
  });

  it('lists forks under the chat they came from, newest first, a fork of a fork under the first chat', () => {
    const parents: Record<string, string> = { f1: 'a', f2: 'a', f3: 'f1' };
    const view = buildChatList([chat('a', 5), chat('f1', 6), chat('f2', 8), chat('f3', 7), chat('b', 9)], { ...options, parentOf: name => parents[name] });
    expect(names(view.sections[0]!.rows)).toEqual(['b', 'a']);
    expect(view.sections[0]!.rows[1]!.children.map(s => s.name)).toEqual(['f2', 'f3', 'f1']);
  });

  it('lists a fork on its own when its parent is missing or archived, and survives a loop of parents', () => {
    const parents: Record<string, string> = { f1: 'gone', f2: 'z', x: 'y', y: 'x' };
    const view = buildChatList([chat('f1', 6), chat('f2', 8), chat('z', 7, { archived: true }), chat('x', 3), chat('y', 2)], { ...options, parentOf: name => parents[name] });
    const rows = view.sections[0]!.rows;
    expect(names(rows)).toContain('f1');
    expect(names(rows)).toContain('f2');
    expect(rows.flatMap(row => [row.session.name, ...row.children.map(s => s.name)]).sort()).toEqual(['f1', 'f2', 'x', 'y']);
  });

  it('never hides the open chat in the archive', () => {
    const view = buildChatList(items, { ...options, activeName: 'z' });
    expect(names(view.sections[0]!.rows)).toEqual(['a', 'b', 'z']);
    expect(view.archived).toEqual([]);
  });
});

describe('showsChildren', () => {
  const children = [{ name: 'f1' }];
  it('is open by default, closed when collapsed, and always open around the open chat', () => {
    expect(showsChildren('a', children, new Set(), undefined)).toBe(true);
    expect(showsChildren('a', children, new Set(['a']), undefined)).toBe(false);
    expect(showsChildren('a', children, new Set(['a']), 'f1')).toBe(true);
    expect(showsChildren('a', [], new Set(), undefined)).toBe(false);
  });
});

describe('orderFromIndex', () => {
  it('falls back to newest first', () => {
    expect([orderFromIndex(0), orderFromIndex(1), orderFromIndex(2), orderFromIndex(9)]).toEqual(['recent', 'date', 'name', 'recent']);
  });
});

describe('user groups', () => {
  const groups: Record<string, string> = { a: 'Release', c: 'bugs', d: 'Release' };
  const items = [chat('a', 9), chat('b', 8), chat('c', 7), chat('d', 6), chat('p', 5, { pinned: true })];

  it('lists a section\'s groups by name, each in the usual order, and the other chats after them', () => {
    const view = buildChatList(items, { ...options, groupOf: name => groups[name] });
    const [section] = view.sections;
    expect(section.groups?.map(group => [group.name, names(group.rows)])).toEqual([['bugs', ['c']], ['Release', ['a', 'd']]]);
    expect(names(section.rows)).toEqual(['b']);
    expect(names(view.pinned)).toEqual(['p']);
  });

  it('keeps a project section that holds only grouped chats', () => {
    const projects = { groups: [{ key: 'shop', name: 'shop' }], keyOf: () => 'shop' };
    const view = buildChatList([chat('a', 9)], { ...options, projects, groupOf: name => groups[name] });
    expect(view.sections).toHaveLength(1);
    expect(view.sections[0].rows).toEqual([]);
    expect(view.sections[0].groups?.[0].name).toBe('Release');
  });

  it('does not use groups when grouping by date', () => {
    const view = buildChatList(items, { ...options, order: 'date', groupOf: name => groups[name] });
    expect(view.sections.every(section => !section.groups)).toBe(true);
  });
});
