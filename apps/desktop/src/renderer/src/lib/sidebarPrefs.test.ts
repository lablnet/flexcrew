import { describe, it, expect } from 'vitest';
import { DEFAULT_SIDEBAR_PREFS, isCollapsed, sanitizeSidebarPrefs } from './sidebarPrefs.js';

describe('sidebar prefs', () => {
  it('is closed by default and shows the hint', () => {
    expect(isCollapsed(DEFAULT_SIDEBAR_PREFS)).toBe(true);
    expect(DEFAULT_SIDEBAR_PREFS.hintDismissed).toBe(false);
  });
  it('respects an explicit open choice', () => {
    expect(isCollapsed(sanitizeSidebarPrefs({ collapsed: false, hintDismissed: true }))).toBe(false);
  });
  it('falls back safely on corrupt data', () => {
    expect(sanitizeSidebarPrefs('x')).toEqual(DEFAULT_SIDEBAR_PREFS);
    expect(sanitizeSidebarPrefs({ collapsed: 'no', hintDismissed: 1 })).toEqual({ collapsed: undefined, hintDismissed: false });
  });
});
