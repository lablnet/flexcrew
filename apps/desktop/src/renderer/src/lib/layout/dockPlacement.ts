import type { AgentMode } from '@flexcrew/core/types/agent.js';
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
}

export interface DockPlacement {
  /** The chat's page is in front, so panes can be docked and are on screen. */
  available: boolean;
  /** The docked panes this chat can show. */
  panes: readonly PaneId[];
  /** The dock exists (mounted), on screen or not. */
  mounted: boolean;
  /** The dock is on screen (before the window's width has its say; see `sidePanelLayout`). */
  shown: boolean;
  /** The pane is in the dock or in a window of its own, so it is not also a dialog or a drawer. */
  isDocked: (pane: PaneId) => boolean;
}

/** Timeline and Tests belong to Code chats; in a Cowork chat a remembered one is simply not shown. */
const CODE_ONLY: readonly PaneId[] = ['timeline', 'tests', 'project'];

export function dockPlacement({ agentMode, mainView, open, popped }: DockPlacementInput): DockPlacement {
  const isCodeChat = agentMode === 'build';
  const hasDock = isCodeChat || agentMode === 'cowork';
  const available = hasDock && (mainView === 'code' || mainView === 'cowork');
  const allowed = (pane: PaneId) => isCodeChat || !CODE_ONLY.includes(pane);
  const panes = open.filter(allowed);
  return {
    available,
    panes,
    mounted: hasDock && panes.length > 0,
    shown: available && panes.length > 0,
    // A pane in its own window exists only with the chat's page; a docked one stays docked while hidden.
    isDocked: pane => allowed(pane) && ((hasDock && open.includes(pane)) || (available && popped.includes(pane))),
  };
}
