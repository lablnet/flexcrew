import { useSyncExternalStore } from 'react';
import { createPersistedFlag } from '../lib/persistedFlag.js';

const store = createPersistedFlag('flexcrew.rail.labels.v1', false);

/** Whether the icon rail shows names next to its icons. Remembered across launches. */
export function useRailLabels(): [boolean, (next: boolean) => void] {
  const showLabels = useSyncExternalStore(store.subscribe, store.get);
  return [showLabels, store.set];
}
