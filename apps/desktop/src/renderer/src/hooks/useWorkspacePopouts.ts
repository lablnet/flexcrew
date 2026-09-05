import { useCallback, useState } from 'react';
import type { PaneId } from '../lib/layout/paneLayout.js';

/** The part of the workspace dock this needs. */
interface DockControls {
  open(pane: PaneId): void;
  close(pane: PaneId): void;
}

/**
 * Panes moved out of the dock into a window of their own (this session only; a closed window just
 * closes the pane). A pane that has its own window is never opened a second time in the dock.
 */
export function useWorkspacePopouts(dock: DockControls) {
  const [popped, setPopped] = useState<PaneId[]>([]);
  const isPopped = useCallback((pane: PaneId) => popped.includes(pane), [popped]);
  const popOut = useCallback((pane: PaneId) => { dock.close(pane); setPopped(current => (current.includes(pane) ? current : [...current, pane])); }, [dock.close]);
  const windowClosed = useCallback((pane: PaneId) => setPopped(current => current.filter(item => item !== pane)), []);
  const dockBack = useCallback((pane: PaneId) => { windowClosed(pane); dock.open(pane); }, [windowClosed, dock.open]);
  /** Bring a pane up: a pane that has its own window is not opened a second time in the dock. */
  const showPane = useCallback((pane: PaneId) => { if (!isPopped(pane)) dock.open(pane); }, [isPopped, dock.open]);
  const closeAllWindows = useCallback(() => setPopped([]), []);
  return { popped, isPopped, popOut, windowClosed, dockBack, showPane, closeAllWindows };
}

export type WorkspacePopouts = ReturnType<typeof useWorkspacePopouts>;
