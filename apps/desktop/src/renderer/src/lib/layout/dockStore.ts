import { createKeyedStore } from '../persistedByKey.js';
import { EMPTY_LAYOUT, deserializeLayout, serializeLayout, type PaneLayout } from './paneLayout.js';

/** The dock layout of each chat, remembered across restarts. One entry per chat; a bad value reads as an empty dock. */
const store = createKeyedStore<PaneLayout>({
  prefix: 'flexcrew.dock.v1.',
  parse: raw => deserializeLayout(raw),
  serialize: serializeLayout,
});

export function readDockLayout(sessionName: string | undefined): PaneLayout {
  return store.read(sessionName) ?? EMPTY_LAYOUT;
}

/** An empty dock removes the entry. */
export function writeDockLayout(sessionName: string | undefined, layout: PaneLayout): void {
  store.write(sessionName, layout.root ? layout : null);
}

export const forgetDockLayout = store.forget;
export const pruneDockLayouts = store.prune;
