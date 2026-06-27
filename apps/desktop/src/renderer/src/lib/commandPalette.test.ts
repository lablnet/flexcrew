import { describe, it, expect } from 'vitest';
import { filterPaletteItems, groupPaletteItems, scoreItem, type PaletteItem } from './commandPalette.js';

const item = (title: string, group = 'Actions', keywords?: string[]): PaletteItem => ({ id: title, title, group, keywords, run: () => {} });

describe('command palette', () => {
  const items = [item('New chat'), item('Open settings', 'Settings', ['preferences']), item('Switch to Cowork', 'Modes'), item('Appearance')];
  it('keeps order for an empty query', () => {
    expect(filterPaletteItems(items, '  ').map(i => i.title)).toEqual(items.map(i => i.title));
  });
  it('ranks prefix above substring and drops non-matches', () => {
    expect(filterPaletteItems(items, 'new')[0]!.title).toBe('New chat');
    expect(filterPaletteItems(items, 'zzz')).toEqual([]);
  });
  it('matches keywords, groups and subsequences', () => {
    expect(filterPaletteItems(items, 'preferences').map(i => i.title)).toEqual(['Open settings']);
    expect(scoreItem(item('New chat'), 'nwch')).toBeGreaterThan(0);
    expect(scoreItem(item('Switch to Cowork'), 'th')).toBe(-1);
  });
  it('groups items preserving first-appearance order', () => {
    expect(groupPaletteItems([item('a', 'X'), item('b', 'Y'), item('c', 'X')]).map(g => [g.group, g.items.length])).toEqual([['X', 2], ['Y', 1]]);
  });
});
