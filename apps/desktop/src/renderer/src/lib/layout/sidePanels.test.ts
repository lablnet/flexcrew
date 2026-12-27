import { describe, expect, it } from 'vitest';
import { SPLIT_PAGE_MIN_WIDTH, sidePanelLayout } from './sidePanels.js';

const base = { railWide: false, listOpen: true, sideChatOpen: false, dockShown: false };

describe('sidePanelLayout', () => {
  it('shows everything in a wide window', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1920, sideChatOpen: true, dockShown: true })).toMatchObject({ showChatList: true, showDock: true });
  });

  it('closes the chat list in the smallest window, so the chat never goes under the panel', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, dockShown: true })).toMatchObject({ showChatList: false, showDock: true });
    expect(sidePanelLayout({ ...base, windowWidth: 900 })).toMatchObject({ showChatList: true, showDock: false });
  });

  it('lets the panel step aside while Side Chat is open when both do not fit beside the chat', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 900, sideChatOpen: true, dockShown: true })).toMatchObject({ showChatList: false, showDock: false });
    expect(sidePanelLayout({ ...base, windowWidth: 1280, sideChatOpen: true, dockShown: true }).showDock).toBe(true);
  });

  it('counts the wider rail and keeps the list closed when the user closed it', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1100, railWide: true, dockShown: true }).showChatList).toBe(false);
    expect(sidePanelLayout({ ...base, windowWidth: 1920, listOpen: false }).showChatList).toBe(false);
  });

  it('keeps the chat list beside a chat in a zoomed-in window', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 722 }).showChatList).toBe(true);
  });

  it('gives a page that is split in two the list’s room when it needs it', () => {
    const split = { ...base, pageMinWidth: SPLIT_PAGE_MIN_WIDTH };
    expect(sidePanelLayout({ ...split, windowWidth: 900 })).toMatchObject({ showChatList: false, chatListFits: false });
    expect(sidePanelLayout({ ...split, windowWidth: 1280 }).showChatList).toBe(true);
  });

  it('says whether the list would fit also when the user closed it', () => {
    expect(sidePanelLayout({ ...base, windowWidth: 1280, listOpen: false })).toMatchObject({ showChatList: false, chatListFits: true });
  });
});
