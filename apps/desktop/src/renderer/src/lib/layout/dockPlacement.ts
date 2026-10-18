import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { paneAllowed } from './paneCatalog.js';
import type { PaneId } from './paneLayout.js';

/**
 * Where the open chat's docked panes are. Code and Cowork chats have a dock. It is on screen only
 * while that chat's page is in front; behind another page of the same chat (Schedule, Projects) it
 * stays mounted and hidden, so its panes keep what they hold (a docked file's unsaved text).
 */
export interface DockPlacementInput {
  agentMode: AgentMode | undefined;
  /** The page in front. */
  mainView: string;
  /** The panes in the dock's layout. */
  open: readonly PaneId[];
  /** The panes moved to a window of their own. */
  popped: readonly PaneId[];
  /** The user has the panel open. It can be open with no pane in it (it then lists what to open). */
  panelOpen: boolean;
}

export interface DockPlacement {
  /** The chat's page is in front, so panes can be docked and are on screen. */
  available: boolean;
  /** The docked panes this chat can show. */
  panes: readonly PaneId[];
  /** The dock exists (mounted), on screen or not. */
  mounted: boolean;
  /** The panel is on screen (before the window's width has its say; see `sidePanelLayout`). */
  shown: boolean;
  /** The pane is in the dock or in a window of its own, so it is not also a dialog or a drawer. */
  isDocked: (pane: PaneId) => boolean;
}

export function dockPlacement({ agentMode, mainView, open, popped, panelOpen }: DockPlacementInput): DockPlacement {
  const isCodeChat = agentMode === 'build';
  const hasDock = isCodeChat || agentMode === 'cowork';
  const available = hasDock && (mainView === 'code' || mainView === 'cowork');
  const allowed = (pane: PaneId) => paneAllowed(pane, isCodeChat ? 'code' : 'cowork');
  const panes = open.filter(allowed);
  return {
    available,
    panes,
    // Closed with panes in it, the dock stays mounted (hidden) so they keep what they hold.
    mounted: hasDock && (panes.length > 0 || panelOpen),
    shown: available && panelOpen,
    // A pane in its own window exists only with the chat's page; a docked one stays docked while hidden.
    isDocked: pane => allowed(pane) && ((hasDock && open.includes(pane)) || (available && popped.includes(pane))),
  };
}
