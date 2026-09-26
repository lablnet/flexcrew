/**
 * Which side panels fit beside the chat. In a compact window (under 1400px) there is room for one
 * panel next to the chat: Side Chat or the dock take the place of the right sidebar (Progress,
 * session context), whose Plan and Tasks can be docked anyway. Without this the chat column is
 * squeezed until its words break letter by letter.
 */
export function rightSidebarFits({ compact, sideChatOpen, dockShown }: { compact: boolean; sideChatOpen: boolean; dockShown: boolean }): boolean {
  return !compact || (!sideChatOpen && !dockShown);
}
