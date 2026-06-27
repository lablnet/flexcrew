import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { loadSidebarPrefs, saveSidebarPrefs, isCollapsed, type SidebarPrefs } from '../lib/sidebarPrefs.js';

/** Shared store so every right sidebar (Cowork, Code) stays in step and survives restarts. */
let prefs: SidebarPrefs = loadSidebarPrefs();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
const getSnapshot = () => prefs;
function update(patch: Partial<SidebarPrefs>) {
  prefs = { ...prefs, ...patch };
  saveSidebarPrefs(prefs);
  listeners.forEach(l => l());
}

/**
 * Collapse state for the right-hand sidebar. Closed by default; the user's explicit choice
 * is remembered. `autoExpand` (e.g. the agent opened the browser) opens it for this view
 * without changing the saved preference.
 */
export function useSidebarCollapse(autoExpand = false) {
  const stored = useSyncExternalStore(subscribe, getSnapshot);
  const [forcedOpen, setForcedOpen] = useState(false);
  useEffect(() => { if (autoExpand) setForcedOpen(true); }, [autoExpand]);

  const collapsed = isCollapsed(stored) && !forcedOpen;
  const setCollapsed = useCallback((next: boolean) => {
    setForcedOpen(false);
    // Opening it is also an answer to the hint, so never show the hint again.
    update({ collapsed: next, ...(next ? {} : { hintDismissed: true }) });
  }, []);
  const dismissHint = useCallback(() => update({ hintDismissed: true }), []);

  return { collapsed, setCollapsed, showHint: collapsed && !stored.hintDismissed, dismissHint };
}
