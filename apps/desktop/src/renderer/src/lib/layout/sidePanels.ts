/**
 * Which side panels fit beside the chat. The window is a row: the rail, the chat list, the chat
 * (with the right sidebar: Progress and session context), the dock and Side Chat. The chat keeps a
 * readable width; the panels that can give way do so, in this order:
 *
 * 1. The right sidebar shrinks to its minimum, then closes (its Plan and Tasks can be docked). While
 *    the browser is open in it, it counts as part of the chat instead: the chat list and the dock
 *    (beside Side Chat) give way for it first, and it closes only when it still does not fit.
 * 2. The chat list closes (the rail's toggle brings it back once there is room).
 * 3. When Side Chat and the dock still do not both fit, the dock steps aside while Side Chat is
 *    open (Side Chat is what the user opened last); it comes back when Side Chat closes.
 *
 * Without this the chat column is squeezed until its words break letter by letter, is painted under
 * the dock, or Side Chat runs off the window.
 */

/** The narrowest the chat column gets. */
export const CHAT_MIN_WIDTH = 360;
/** The narrowest the right sidebar gets before it closes. */
export const RIGHT_SIDEBAR_MIN_WIDTH = 240;
/** The narrowest the dock gets. */
export const DOCK_MIN_WIDTH = 300;

const RAIL_WIDTH = 56;
const RAIL_WIDE_WIDTH = 192;
const CHAT_LIST_WIDTH = 256;
/** Side Chat is `clamp(280px, 29vw, 420px)` wide. */
const sideChatWidth = (windowWidth: number) => Math.min(420, Math.max(280, Math.round(windowWidth * 0.29)));
/** Borders and the shell's own spacing. */
const GUTTER = 16;

export interface SidePanelInput {
  windowWidth: number;
  /** The rail shows names (wider). */
  railWide: boolean;
  /** The user wants the chat list open. */
  listOpen: boolean;
  sideChatOpen: boolean;
  dockShown: boolean;
  /** The browser is open in the right sidebar, so the sidebar is wanted on screen. */
  sidebarBrowserOpen?: boolean;
}

export interface SidePanelLayout {
  showChatList: boolean;
  showRightSidebar: boolean;
  /** False only while Side Chat needs the dock's room. */
  showDock: boolean;
}

export function sidePanelLayout({ windowWidth, railWide, listOpen, sideChatOpen, dockShown, sidebarBrowserOpen = false }: SidePanelInput): SidePanelLayout {
  const withSidebar = CHAT_MIN_WIDTH + RIGHT_SIDEBAR_MIN_WIDTH;
  // What the chat needs before another panel may take room: itself, plus the sidebar while the browser is in it.
  const chatNeeds = sidebarBrowserOpen ? withSidebar : CHAT_MIN_WIDTH;
  const beside = windowWidth - (railWide ? RAIL_WIDE_WIDTH : RAIL_WIDTH) - (sideChatOpen ? sideChatWidth(windowWidth) : 0) - GUTTER;
  const showDock = dockShown && (!sideChatOpen || beside - DOCK_MIN_WIDTH >= chatNeeds);
  const room = beside - (showDock ? DOCK_MIN_WIDTH : 0);
  const showChatList = listOpen && room - CHAT_LIST_WIDTH >= chatNeeds;
  const forChat = room - (showChatList ? CHAT_LIST_WIDTH : 0);
  return { showChatList, showRightSidebar: forChat >= withSidebar, showDock };
}
