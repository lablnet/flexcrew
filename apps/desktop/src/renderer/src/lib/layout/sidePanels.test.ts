import { describe, expect, it } from 'vitest';
import { sidePanelLayout } from './sidePanels.js';

const base = { railWide: false, listOpen: true, sideChatOpen: false, dockShown: false };

describe('sidePanelLayout', () => {
  it('shows everything in a wide window', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1920, sideChatOpen: true, dockShown: true })).toEqual({ showChatList: true, showDock: true });
  });

  it('closes the chat list in the smallest window, so the chat never goes under the panel', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, dockShown: true })).toEqual({ showChatList: false, showDock: true });
    expect(sidePanelLayout({ ...base, windowWidth: 900 })).toEqual({ showChatList: true, showDock: false });
  });

  it('lets the panel step aside while Side Chat is open when both do not fit beside the chat', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, sideChatOpen: true, dockShown: true })).toEqual({ showChatList: false, showDock: false });
    expect(sidePanelLayout({ ...base, windowWidth: 1280, sideChatOpen: true, dockShown: true }).showDock).toBe(true);
  });

  it('counts the wider rail and keeps the list closed when the user closed it', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1100, railWide: true, dockShown: true }).showChatList).toBe(false);
    expect(sidePanelLayout({ ...base, windowWidth: 1920, listOpen: false }).showChatList).toBe(false);
  });
});
