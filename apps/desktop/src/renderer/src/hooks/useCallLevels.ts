import { useSyncExternalStore } from 'react';
import type { CallLevels, LevelStore } from '../lib/voice/levelStore.js';

/** Subscribe a meter/orb component to live call levels without re-rendering its parents. */
export function useCallLevels(store: LevelStore): CallLevels {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
