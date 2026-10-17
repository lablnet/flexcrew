import { useEffect, useRef, useState, type RefObject } from 'react';
import { createDockview, type DockviewApi } from 'dockview';
import { fromDockviewLayout, serializeLayout, toDockviewLayout, type PaneId, type PaneLayout } from '../lib/layout/paneLayout.js';

/**
 * Binds the `dockview` library to our layout model. The model is the source of truth: it is
 * applied to the library when it changes, and what the user does in the library (drag, dock,
 * resize, close a tab) is read back as a new model. Pane contents are React portals into the
 * elements returned here.
 */
export function useDockview(container: RefObject<HTMLDivElement | null>, layout: PaneLayout, onLayout: (layout: PaneLayout) => void) {
  const [hosts, setHosts] = useState<Partial<Record<PaneId, HTMLElement>>>({});
  // Whether each pane is the one showing in its group. A pane behind another tab has no size, so
  // anything measuring itself (the native browser page) must know to step aside.
  const [visible, setVisible] = useState<Partial<Record<PaneId, boolean>>>({});
  const api = useRef<DockviewApi | null>(null);
  // The model the library currently shows, as text, so neither side echoes the other.
  const shown = useRef('');
  const applying = useRef(false);
  const report = useRef(onLayout);
  report.current = onLayout;

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const dock = createDockview(element, {
      // Panes stay inside the app window: pop-out and floating groups are not part of this dock.
      disableFloatingGroups: true,
      // Our own theme class: without one the library applies its dark "abyss" colours, whatever the app's theme is.
      className: 'flexcrew-dock-theme',
      createComponent: ({ id }) => {
        const host = document.createElement('div');
        host.className = 'h-full w-full overflow-hidden';
        setHosts(current => ({ ...current, [id]: host }));
        let watch: { dispose(): void } | undefined;
        return {
          element: host,
          init: ({ api: panel }) => {
            setVisible(current => ({ ...current, [id]: panel.isVisible }));
            watch = panel.onDidVisibilityChange(event => setVisible(current => ({ ...current, [id]: event.isVisible })));
          },
          dispose: () => {
            watch?.dispose();
            setVisible(current => {
              const next = { ...current };
              delete next[id as PaneId];
              return next;
            });
            setHosts(current => {
              if (current[id as PaneId] !== host) return current;
              const next = { ...current };
              delete next[id as PaneId];
              return next;
            });
          },
        };
      },
    });
    api.current = dock;
    const subscription = dock.onDidLayoutChange(() => {
      if (applying.current) return;
      const next = fromDockviewLayout(dock.toJSON());
      shown.current = serializeLayout(next);
      report.current(next);
    });
    return () => {
      subscription.dispose();
      api.current = null;
      shown.current = '';
      dock.dispose();
    };
  }, [container]);

  useEffect(() => {
    const dock = api.current;
    const element = container.current;
    if (!dock || !element) return;
    const text = serializeLayout(layout);
    if (text === shown.current) return;
    shown.current = text;
    applying.current = true;
    try {
      const saved = toDockviewLayout(layout, Math.max(element.clientWidth, 200), Math.max(element.clientHeight, 200));
      if (saved) dock.fromJSON(saved as unknown as Parameters<DockviewApi['fromJSON']>[0]);
      else dock.clear();
    } finally {
      applying.current = false;
    }
  }, [container, layout]);

  return { hosts, visible };
}
