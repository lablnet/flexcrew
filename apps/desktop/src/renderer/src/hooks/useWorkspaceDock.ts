import { useCallback, useEffect, useMemo, useState } from 'react';
import { readDockLayout, writeDockLayout } from '../lib/layout/dockStore.js';
import { readPanelOpen, writePanelOpen } from '../lib/layout/panelStore.js';
import { EMPTY_LAYOUT, closePane, isPaneOpen, openPane, openPanes, serializeLayout, type PaneId, type PaneLayout } from '../lib/layout/paneLayout.js';

/**
 * The dock beside a chat: which panes are docked and how they are arranged. The layout belongs to
 * the chat and is remembered; every change goes through the pure rules in `lib/layout/paneLayout`.
 */
export function useWorkspaceDock(sessionName: string | undefined) {
  const [layout, setLayoutState] = useState<PaneLayout>(() => readDockLayout(sessionName));

  // Whether the panel is on screen. Never chosen: it follows whether it holds a pane (how docks were before it could be empty).
  const [panelOpen, setPanelOpenState] = useState<boolean>(() => readPanelOpen(sessionName) ?? openPanes(readDockLayout(sessionName)).length > 0);

  // Another chat has its own dock.
  useEffect(() => {
    const stored = readDockLayout(sessionName);
    setLayoutState(stored);
    setPanelOpenState(readPanelOpen(sessionName) ?? openPanes(stored).length > 0);
  }, [sessionName]);

  const setPanelOpen = useCallback((open: boolean) => {
    setPanelOpenState(open);
    writePanelOpen(sessionName, open);
  }, [sessionName]);

  const setLayout = useCallback((next: PaneLayout) => {
    setLayoutState(current => {
      if (serializeLayout(current) === serializeLayout(next)) return current;
      writeDockLayout(sessionName, next);
      return next;
    });
  }, [sessionName]);

  const update = useCallback((change: (current: PaneLayout) => PaneLayout) => {
    setLayoutState(current => {
      const next = change(current);
      writeDockLayout(sessionName, next);
      return next;
    });
  }, [sessionName]);

  const panes = useMemo(() => openPanes(layout), [layout]);
  return {
    layout,
    panes,
    /** Take what the dock reports after the user dragged, resized or closed something. */
    setLayout,
    panelOpen,
    setPanelOpen,
    /** Open a pane as a tab, opening the panel with it. */
    open: useCallback((pane: PaneId) => { setPanelOpen(true); update(current => openPane(current, pane)); }, [update, setPanelOpen]),
    close: useCallback((pane: PaneId) => update(current => closePane(current, pane)), [update]),
    /** Close every pane and the panel. */
    reset: useCallback(() => { update(() => EMPTY_LAYOUT); setPanelOpen(false); }, [update, setPanelOpen]),
    isOpen: useCallback((pane: PaneId) => isPaneOpen(layout, pane), [layout]),
  };
}

export type WorkspaceDockController = ReturnType<typeof useWorkspaceDock>;
