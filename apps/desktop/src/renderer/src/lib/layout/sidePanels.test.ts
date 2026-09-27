import { describe, expect, it } from 'vitest';
import { sidePanelLayout } from './sidePanels.js';

const base = { railWide: false, listOpen: true, sideChatOpen: false, dockShown: false };

describe('sidePanelLayout', () => {
  it('shows everything in a wide window', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1920, sideChatOpen: true, dockShown: true })).toEqual({ showChatList: true, showRightSidebar: true, showDock: true });
  });

  it('closes the right sidebar first when the dock and Side Chat need the room', () => {
    // 1440: rail 56 + Side Chat 418 + dock 300 + 16 leaves 650; the list (256) still fits beside a 360 chat, the sidebar does not.
    expect(sidePanelLayout({ ...base, windowWidth: 1440, sideChatOpen: true, dockShown: true })).toEqual({ showChatList: true, showRightSidebar: false, showDock: true });
    expect(sidePanelLayout({ ...base, windowWidth: 1440, dockShown: true })).toEqual({ showChatList: true, showRightSidebar: true, showDock: true });
  });

  it('closes the chat list too in the smallest window, so the chat never goes under the dock', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, dockShown: true })).toEqual({ showChatList: false, showRightSidebar: false, showDock: true });
    expect(sidePanelLayout({ ...base, windowWidth: 900 })).toEqual({ showChatList: true, showRightSidebar: false, showDock: false });
  });

  it('lets the dock step aside while Side Chat is open when both do not fit beside the chat', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, sideChatOpen: true, dockShown: true })).toEqual({ showChatList: false, showRightSidebar: false, showDock: false });
    expect(sidePanelLayout({ ...base, windowWidth: 1280, sideChatOpen: true, dockShown: true }).showDock).toBe(true);
  });

  it('counts the wider rail and keeps the list closed when the user closed it', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1100, railWide: true, dockShown: true }).showChatList).toBe(false);
    expect(sidePanelLayout({ ...base, windowWidth: 1920, listOpen: false }).showChatList).toBe(false);
  });
});
