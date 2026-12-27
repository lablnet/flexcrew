/**
 * Which side panels fit beside the chat. The window is a row: the rail, the chat list, the chat, the
 * panel beside it (files, plan, browser, Side Chat and the rest, as tabs) and, in chats that have no
 * such panel, Side Chat in a column of its own. The chat keeps a readable width; the others give
 * way in this order:
 *
 * 1. The chat list closes (the rail's toggle then opens it over the page, `useChatListDrawer`).
 * 2. When Side Chat's own column and the panel still do not both fit, the panel steps aside while
 *    Side Chat is open (it is what the user opened last); it comes back when Side Chat closes.
 *
 * Without this the chat column is squeezed until its words break letter by letter, is painted under
 * the panel, or Side Chat runs off the window.
 */

/** The narrowest the chat column gets. */
export const CHAT_MIN_WIDTH = 360;
/** The narrowest a page gets that is split in two itself: Design, Diagram and DataHub (the chat and its canvas, studio or browser). */
export const SPLIT_PAGE_MIN_WIDTH = 660;
/** The narrowest the panel beside the chat gets. */
export const DOCK_MIN_WIDTH = 300;

// The widths below are the ones the panels are drawn with: each component takes its width from
// here, so this rule and the page cannot disagree.
/** The icon rail, and the rail with names beside its icons. */
export const RAIL_WIDTH = 56;
export const RAIL_WIDE_WIDTH = 192;
/** The chat list takes a share of a small window, within limits. */
const CHAT_LIST = { min: 216, percent: 30, max: 256 };
/** The chat list's width as CSS. */
export const CHAT_LIST_WIDTH_CSS = `clamp(${CHAT_LIST.min}px, ${CHAT_LIST.percent}vw, ${CHAT_LIST.max}px)`;
/** Side Chat takes a share of the window, within limits. */
const SIDE_CHAT = { min: 280, percent: 29, max: 420 };
/** Side Chat's width as CSS. */
export const SIDE_CHAT_WIDTH_CSS = `clamp(${SIDE_CHAT.min}px, ${SIDE_CHAT.percent}vw, ${SIDE_CHAT.max}px)`;
const share = ({ min, percent, max }: typeof SIDE_CHAT, windowWidth: number) => Math.min(max, Math.max(min, Math.round((windowWidth * percent) / 100)));
/** Borders and the shell's own spacing. */
const GUTTER = 16;

export interface SidePanelInput {
  windowWidth: number;
  /** The rail shows names (wider). */
  railWide: boolean;
  /** The user wants the chat list open. */
  listOpen: boolean;
  sideChatOpen: boolean;
  /** The panel beside the chat is on screen (`dockPlacement`). */
  dockShown: boolean;
  /** The least the page itself needs: a chat, or a page that is split in two. */
  pageMinWidth?: number;
}

export interface SidePanelLayout {
  showChatList: boolean;
  /** There is room for the chat list beside the page, whether or not the user wants it. */
  chatListFits: boolean;
  /** False only while Side Chat needs the dock's room. */
  showDock: boolean;
}

export function sidePanelLayout({ windowWidth, railWide, listOpen, sideChatOpen, dockShown, pageMinWidth = CHAT_MIN_WIDTH }: SidePanelInput): SidePanelLayout {
  const beside = windowWidth - (railWide ? RAIL_WIDE_WIDTH : RAIL_WIDTH) - (sideChatOpen ? share(SIDE_CHAT, windowWidth) : 0) - GUTTER;
  const showDock = dockShown && (!sideChatOpen || beside - DOCK_MIN_WIDTH >= CHAT_MIN_WIDTH);
  const room = beside - (showDock ? DOCK_MIN_WIDTH : 0);
  const chatListFits = room - share(CHAT_LIST, windowWidth) >= pageMinWidth;
  return { showChatList: listOpen && chatListFits, chatListFits, showDock };
}
