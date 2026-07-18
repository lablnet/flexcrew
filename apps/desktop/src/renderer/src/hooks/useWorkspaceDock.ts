import { useCallback, useEffect, useMemo, useState } from 'react';
import { readDockLayout, writeDockLayout } from '../lib/layout/dockStore.js';
import { EMPTY_LAYOUT, closePane, isPaneOpen, openPane, openPanes, serializeLayout, type PaneId, type PaneLayout } from '../lib/layout/paneLayout.js';

/**
 * The dock beside a chat: which panes are docked and how they are arranged. The layout belongs to
 * the chat and is remembered; every change goes through the pure rules in `lib/layout/paneLayout`.
 */
export function useWorkspaceDock(sessionName: string | undefined) {
  const [layout, setLayoutState] = useState<PaneLayout>(() => readDockLayout(sessionName));

  // Another chat has its own dock.
  useEffect(() => { setLayoutState(readDockLayout(sessionName)); }, [sessionName]);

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
    open: useCallback((pane: PaneId) => update(current => openPane(current, pane)), [update]),
    close: useCallback((pane: PaneId) => update(current => closePane(current, pane)), [update]),
    /** Close every pane. */
    reset: useCallback(() => update(() => EMPTY_LAYOUT), [update]),
    isOpen: useCallback((pane: PaneId) => isPaneOpen(layout, pane), [layout]),
  };
}

export type WorkspaceDockController = ReturnType<typeof useWorkspaceDock>;
