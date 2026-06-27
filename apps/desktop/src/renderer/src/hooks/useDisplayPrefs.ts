import { useSyncExternalStore } from 'react';
import { displayController } from '../lib/displayController.js';

export function useDisplayPrefs() {
  const prefs = useSyncExternalStore(displayController.subscribe, displayController.get);
  return { prefs, update: displayController.update };
}
