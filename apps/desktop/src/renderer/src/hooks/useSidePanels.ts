import { SPLIT_PAGE_MIN_WIDTH, sidePanelLayout } from '../lib/layout/sidePanels.js';
import { useChatListDrawer } from './useChatListDrawer.js';
import { useRailLabels } from './useRailLabels.js';
import { useWindowWidth } from './useWindowWidth.js';

interface SidePanelsOptions {
  /** The user wants the chat list open, and how that choice is changed. */
  listOpen: boolean;
  setListOpen: (open: boolean) => void;
  sideChatOpen: boolean;
  closeSideChat: () => void;
  /** The panel beside the chat would be on screen (`dockPlacement`). */
  dockShown: boolean;
  /** The page in front is split in two itself (Design, Diagram, DataHub), so it needs more room than a chat. */
  splitPage: boolean;
}

/**
 * Which side panels fit beside the chat in the window as it is now (`sidePanelLayout`). It
 * supplies what the rule needs from the page: the window's width and the rail's width.
 */
export function useSidePanels({ listOpen, setListOpen, sideChatOpen, closeSideChat, dockShown, splitPage }: SidePanelsOptions) {
  const windowWidth = useWindowWidth();
  const [railWide] = useRailLabels();
  const panels = sidePanelLayout({ windowWidth, railWide, listOpen, sideChatOpen, dockShown, pageMinWidth: splitPage ? SPLIT_PAGE_MIN_WIDTH : undefined });
  const drawer = useChatListDrawer(!panels.chatListFits);
  return {
    ...panels,
    /** The chat list drawn over the page, while it does not fit beside it. */
    drawer,
    /** The rail's button and ⌘B: open or close the list, over the page when there is no room beside it. */
    toggleChatList: () => {
      if (panels.chatListFits) setListOpen(!listOpen);
      else if (listOpen && sideChatOpen) closeSideChat();
      else drawer.toggle();
    },
  };
}
