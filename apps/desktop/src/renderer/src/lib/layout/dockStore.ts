import { EMPTY_LAYOUT, deserializeLayout, serializeLayout, type PaneLayout } from './paneLayout.js';

/** The dock layout of each chat, remembered across restarts. One key per chat; a bad value reads as an empty dock. */
const PREFIX = 'flexcrew.dock.v1.';

const keyOf = (sessionName: string) => `${PREFIX}${sessionName}`;

export function readDockLayout(sessionName: string | undefined): PaneLayout {
  if (!sessionName) return EMPTY_LAYOUT;
  try {
    return deserializeLayout(window.localStorage.getItem(keyOf(sessionName)));
  } catch {
    return EMPTY_LAYOUT;
  }
}

export function writeDockLayout(sessionName: string | undefined, layout: PaneLayout): void {
  if (!sessionName) return;
  try {
    if (layout.root) window.localStorage.setItem(keyOf(sessionName), serializeLayout(layout));
    else window.localStorage.removeItem(keyOf(sessionName));
  } catch {
    // Storage unavailable: the layout lasts for this session.
  }
}
