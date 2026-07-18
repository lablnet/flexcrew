import type { PaneId } from './layout/paneLayout.js';

/**
 * Panes that can be moved to a window of their own. These are plain React content that talks to the
 * app through the main window. Left out on purpose: the browser (a native page positioned over this
 * window), the terminal (xterm measures its own document) and the editors (Changes, Timeline and File
 * use Monaco, which sizes and focuses against the window it was created in).
 */
export const POPOUT_PANES: readonly PaneId[] = ['plan', 'tasks', 'chat'];

export function canPopOut(pane: PaneId): boolean {
  return POPOUT_PANES.includes(pane);
}

/** Attributes of `<html>` that carry the theme and display settings; the pop-out window mirrors them. */
export const MIRRORED_ROOT_ATTRIBUTES = ['class', 'style', 'data-platform', 'data-theme', 'lang'] as const;

/** Window features for a popped-out pane: small, resizable, no toolbar. */
export function popoutFeatures(): string {
  return 'popup=yes,width=460,height=680,resizable=yes';
}
