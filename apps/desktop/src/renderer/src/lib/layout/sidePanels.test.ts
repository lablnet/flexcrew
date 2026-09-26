import { describe, expect, it } from 'vitest';
import { rightSidebarFits } from './sidePanels.js';

describe('rightSidebarFits', () => {
  it('keeps the right sidebar in a wide window whatever else is open', () => {
    expect(rightSidebarFits({ compact: false, sideChatOpen: true, dockShown: true })).toBe(true);
  });

  it('gives its place to Side Chat or the dock in a compact window', () => {
    expect(rightSidebarFits({ compact: true, sideChatOpen: false, dockShown: false })).toBe(true);
    expect(rightSidebarFits({ compact: true, sideChatOpen: true, dockShown: false })).toBe(false);
    expect(rightSidebarFits({ compact: true, sideChatOpen: false, dockShown: true })).toBe(false);
  });
});
