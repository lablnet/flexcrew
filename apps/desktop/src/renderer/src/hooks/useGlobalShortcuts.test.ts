import { describe, it, expect } from 'vitest';
import { shortcutFor } from './useGlobalShortcuts.js';

const key = (k: string, o: Partial<KeyboardEvent> = {}) => ({ key: k, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...o });

describe('shortcutFor', () => {
  it('maps mac command shortcuts', () => {
    expect(shortcutFor(key('b', { metaKey: true }), true)).toEqual({ type: 'toggle-chats' });
    expect(shortcutFor(key(',', { metaKey: true }), true)).toEqual({ type: 'open-settings' });
    expect(shortcutFor(key('K', { metaKey: true }), true)).toEqual({ type: 'open-palette' });
  });
  it('uses ctrl elsewhere and ignores other combinations', () => {
    expect(shortcutFor(key('k', { ctrlKey: true }), false)).toEqual({ type: 'open-palette' });
    expect(shortcutFor(key('k', { ctrlKey: true }), true)).toBeNull();
    expect(shortcutFor(key('k', { metaKey: true, shiftKey: true }), true)).toBeNull();
    expect(shortcutFor(key('x', { metaKey: true }), true)).toBeNull();
  });

  it('opens panes with shift', () => {
    expect(shortcutFor(key('D', { metaKey: true, shiftKey: true }), true)).toEqual({ type: 'open-changes' });
    expect(shortcutFor(key('e', { ctrlKey: true, shiftKey: true }), false)).toEqual({ type: 'open-pane', pane: 'files' });
    expect(shortcutFor(key('t', { metaKey: true, shiftKey: true }), true)).toEqual({ type: 'open-pane', pane: 'tasks' });
    expect(shortcutFor(key('d', { metaKey: true, shiftKey: true, altKey: true }), true)).toBeNull();
    expect(shortcutFor(key('d', { ctrlKey: true, shiftKey: true }), true)).toBeNull();
    expect(shortcutFor(key('z', { metaKey: true, shiftKey: true }), true)).toBeNull();
  });
});
