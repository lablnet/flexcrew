import { sidePanelLayout } from '../lib/layout/sidePanels.js';
import { useRailLabels } from './useRailLabels.js';
import { useWindowWidth } from './useWindowWidth.js';

interface SidePanelsOptions {
  /** The user wants the chat list open. */
  listOpen: boolean;
  sideChatOpen: boolean;
  /** The panel beside the chat would be on screen (`dockPlacement`). */
  dockShown: boolean;
}

/**
 * Which side panels fit beside the chat in the window as it is now (`sidePanelLayout`). It
 * supplies what the rule needs from the page: the window's width and the rail's width.
 */
export function useSidePanels({ listOpen, sideChatOpen, dockShown }: SidePanelsOptions) {
  const windowWidth = useWindowWidth();
  const [railWide] = useRailLabels();
  const panels = sidePanelLayout({ windowWidth, railWide, listOpen, sideChatOpen, dockShown });
  return {
    ...panels,
    /** The list is wanted but there is no room: its toggle then makes room instead of opening it. */
    listCrowdedOut: listOpen && !panels.showChatList,
  };
}
