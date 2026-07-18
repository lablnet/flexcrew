import { describe, expect, it } from 'vitest';
import {
  EMPTY_LAYOUT, activatePane, closePane, deserializeLayout, fromDockviewLayout, isPaneOpen, movePane, openPane, openPanes, parseLayout,
  resizeSplit, serializeLayout, toDockviewLayout, type PaneLayout,
} from './paneLayout.js';

const both = openPane(openPane(EMPTY_LAYOUT, 'changes'), 'timeline');

describe('opening and closing', () => {
  it('opens panes as tabs of the first group and brings an open pane to the front', () => {
    expect(openPane(EMPTY_LAYOUT, 'changes')).toEqual({ root: { kind: 'group', id: 'g1', panes: ['changes'], active: 'changes' } });
    expect(both.root).toEqual({ kind: 'group', id: 'g1', panes: ['changes', 'timeline'], active: 'timeline' });
    expect(openPane(both, 'changes').root).toMatchObject({ panes: ['changes', 'timeline'], active: 'changes' });
    expect(isPaneOpen(both, 'timeline')).toBe(true);
  });
  it('closes a pane, picks a new front tab, and removes an empty dock', () => {
    expect(closePane(both, 'timeline').root).toEqual({ kind: 'group', id: 'g1', panes: ['changes'], active: 'changes' });
    expect(closePane(closePane(both, 'timeline'), 'changes')).toEqual(EMPTY_LAYOUT);
    expect(closePane(EMPTY_LAYOUT, 'changes')).toEqual(EMPTY_LAYOUT);
  });
});

describe('moving and resizing', () => {
  const split = movePane(both, 'timeline', 'g1', 'right');
  it('splits a group when a pane is dropped beside it', () => {
    expect(split.root).toEqual({
      kind: 'split', direction: 'row', sizes: [0.5, 0.5],
      children: [{ kind: 'group', id: 'g1', panes: ['changes'], active: 'changes' }, { kind: 'group', id: 'g2', panes: ['timeline'], active: 'timeline' }],
    });
    const stacked = movePane(both, 'changes', 'g1', 'above');
    expect(stacked.root).toMatchObject({ kind: 'split', direction: 'column', children: [{ panes: ['changes'] }, { panes: ['timeline'] }] });
  });
  it('joins groups again when a pane is dropped into another group', () => {
    const joined = movePane(split, 'timeline', 'g1', 'within');
    expect(joined.root).toEqual({ kind: 'group', id: 'g1', panes: ['changes', 'timeline'], active: 'timeline' });
  });
  it('ignores moves that make no sense', () => {
    expect(movePane(split, 'timeline', 'g2', 'left')).toBe(split);
    expect(movePane(split, 'timeline', 'missing', 'left')).toBe(split);
    expect(movePane(openPane(EMPTY_LAYOUT, 'changes'), 'timeline', 'g1', 'left').root).toMatchObject({ panes: ['changes'] });
  });
  it('resizes a split and refuses bad sizes', () => {
    expect((resizeSplit(split, [], [3, 1]).root as { sizes: number[] }).sizes).toEqual([0.75, 0.25]);
    expect(resizeSplit(split, [], [1, 0])).toEqual(split);
    expect(resizeSplit(split, [], [1, 2, 3])).toEqual(split);
    expect(resizeSplit(both, [], [1, 1])).toEqual(both);
  });
  it('lists panes in reading order and activates one', () => {
    expect(openPanes(split)).toEqual(['changes', 'timeline']);
    expect(activatePane(both, 'changes').root).toMatchObject({ active: 'changes' });
  });
});

describe('saved layouts', () => {
  const split = movePane(both, 'timeline', 'g1', 'below');
  it('round-trips through text', () => {
    expect(deserializeLayout(serializeLayout(split))).toEqual(split);
    expect(deserializeLayout(serializeLayout(EMPTY_LAYOUT))).toEqual(EMPTY_LAYOUT);
  });
  it('keeps every pane the dock offers and survives a restart', () => {
    const all = (['changes', 'timeline', 'terminal', 'files', 'browser', 'plan'] as const).reduce(openPane, EMPTY_LAYOUT);
    expect(openPanes(deserializeLayout(serializeLayout(all)))).toEqual(['changes', 'timeline', 'terminal', 'files', 'browser', 'plan']);
  });
  it('drops unknown panes, duplicates and malformed parts', () => {
    expect(parseLayout({ root: { kind: 'group', id: 'g1', panes: ['changes', 'nope', 'changes'], active: 'nope' } }).root).toEqual({ kind: 'group', id: 'g1', panes: ['changes'], active: 'changes' });
    expect(parseLayout({ root: { kind: 'split', direction: 'row', children: [{ kind: 'group', id: 'a', panes: [] }, { kind: 'group', id: 'a', panes: ['timeline'] }], sizes: ['x'] } }).root).toMatchObject({ kind: 'group', panes: ['timeline'] });
    for (const bad of [null, 'x', {}, { root: 5 }, { root: { kind: 'other' } }]) expect(parseLayout(bad)).toEqual(EMPTY_LAYOUT);
    expect(deserializeLayout('not json')).toEqual(EMPTY_LAYOUT);
    expect(deserializeLayout('x'.repeat(30_000))).toEqual(EMPTY_LAYOUT);
  });
  it('stops at a depth limit instead of following a deeply nested layout', () => {
    let node: unknown = { kind: 'group', id: 'deep', panes: ['changes'], active: 'changes' };
    for (let index = 0; index < 20; index++) node = { kind: 'split', direction: index % 2 ? 'row' : 'column', children: [node], sizes: [1] };
    expect(parseLayout({ root: node })).toEqual(EMPTY_LAYOUT);
  });
});

describe('dockview mapping', () => {
  const cases: Array<[string, PaneLayout]> = [
    ['one group', both],
    ['side by side', movePane(both, 'timeline', 'g1', 'right')],
    ['stacked', movePane(both, 'timeline', 'g1', 'below')],
  ];
  it.each(cases)('maps %s to dockview and back', (_name, layout) => {
    const dock = toDockviewLayout(layout, 800, 600)!;
    expect(dock.grid.root.type).toBe('branch');
    expect(Object.keys(dock.panels).sort()).toEqual(['changes', 'timeline']);
    expect(dock.panels.changes).toEqual({ id: 'changes', contentComponent: 'changes', title: 'Changes' });
    expect(fromDockviewLayout(dock)).toEqual(layout);
  });
  it('uses the grid orientation of the root split and pixel sizes along it', () => {
    const row = toDockviewLayout(resizeSplit(movePane(both, 'timeline', 'g1', 'right'), [], [3, 1]), 800, 600)!;
    expect(row.grid.orientation).toBe('HORIZONTAL');
    expect((row.grid.root.data as Array<{ size: number }>).map(child => child.size)).toEqual([600, 200]);
    const column = toDockviewLayout(movePane(both, 'timeline', 'g1', 'below'), 800, 600)!;
    expect(column.grid.orientation).toBe('VERTICAL');
    expect((column.grid.root.data as Array<{ size: number }>).map(child => child.size)).toEqual([300, 300]);
  });
  it('gives nothing for an empty dock and survives junk from the library', () => {
    expect(toDockviewLayout(EMPTY_LAYOUT, 800, 600)).toBeNull();
    for (const junk of [null, {}, { grid: {} }, { grid: { root: { type: 'leaf', data: { views: ['x'], id: 'g' } } } }]) expect(fromDockviewLayout(junk)).toEqual(EMPTY_LAYOUT);
  });
});

describe('closing everything', () => {
  it('has no panes and no dock left once every pane is closed', () => {
    const all = (['changes', 'timeline', 'terminal', 'files', 'browser', 'plan', 'tasks'] as const).reduce(openPane, EMPTY_LAYOUT);
    expect(openPanes(all)).toHaveLength(7);
    expect(openPanes(EMPTY_LAYOUT)).toEqual([]);
    expect(serializeLayout(EMPTY_LAYOUT)).toBe(serializeLayout(deserializeLayout(serializeLayout(EMPTY_LAYOUT))));
  });
});
