import { useEffect, useRef, useState } from 'react';

interface SidebarBrowserOptions {
  sessionName: string | undefined;
  /** The browser is a pane in the dock: asking for it brings that pane forward instead. */
  docked: boolean;
  onShowDocked?: () => void;
  /** The page that has the side panel is in front (a Code or Cowork chat). */
  active: boolean;
  /** The browser came into, or left, the side panel: the layout makes room for the panel while it is there. */
  onShownChange?: (shown: boolean) => void;
}

/**
 * Whether the browser shows in the side panel, and the request to show it (the agent opening a page, or the
 * `open-browser` command). A browser in the dock is the one browser of this chat.
 */
export function useSidebarBrowser({ sessionName, docked, onShowDocked, active, onShownChange }: SidebarBrowserOptions) {
  const [open, setOpen] = useState(false);
  const show = () => {
    if (docked) onShowDocked?.();
    else setOpen(true);
  };
  // The latest `show`, so the subscription below is made once per chat and still sees the current dock state.
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    const off = window.agentApi.onBrowserOpened?.(data => {
      if (!data.sessionName || data.sessionName === sessionName) latest.current();
    });
    return () => off?.();
  }, [sessionName]);
  // A browser in the dock is not in the side panel, whatever was asked for here before it was docked.
  const shown = open && !docked;
  const wanted = shown && active;
  useEffect(() => { onShownChange?.(wanted); }, [wanted, onShownChange]);
  return { open, shown, show, close: () => setOpen(false), toggle: () => setOpen(current => !current) };
}
