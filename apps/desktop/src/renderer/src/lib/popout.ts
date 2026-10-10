import type { PaneId } from './layout/paneLayout.js';

/**
 * Panes that can be moved to a window of their own. These are React content that talks to the app
 * through the main window and is drawn in the new document (the terminal and the Monaco editors
 * measure and focus against the document of the element they are created in, so they work there).
 * Left out on purpose: the browser, which is a native page positioned over the main window.
 */
export const POPOUT_PANES: readonly PaneId[] = ['plan', 'tasks', 'chat', 'terminal', 'files', 'changes', 'timeline', 'subagent'];

export function canPopOut(pane: PaneId): boolean {
  return POPOUT_PANES.includes(pane);
}

/** Attributes of `<html>` that carry the theme and display settings; the pop-out window mirrors them. */
export const MIRRORED_ROOT_ATTRIBUTES = ['class', 'style', 'data-platform', 'data-theme', 'lang'] as const;

/** Window features for a popped-out pane: small, resizable, no toolbar. */
export function popoutFeatures(): string {
  return 'popup=yes,width=460,height=680,resizable=yes';
}
