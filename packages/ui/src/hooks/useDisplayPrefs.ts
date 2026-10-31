import { useSyncExternalStore } from 'react';
import { displayController } from '../theme/displayController.js';

/** React binding for interface size, code font, and code size preferences. */
export function useDisplayPrefs() {
  const prefs = useSyncExternalStore(displayController.subscribe, displayController.get);
  return { prefs, update: displayController.update };
}
