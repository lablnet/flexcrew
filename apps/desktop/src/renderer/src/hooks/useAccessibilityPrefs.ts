import { useSyncExternalStore } from 'react';
import { accessibilityController } from '../lib/accessibility/accessibilityController.js';

/** React binding for the accessibility preferences (Settings → Accessibility). */
export function useAccessibilityPrefs() {
  const prefs = useSyncExternalStore(accessibilityController.subscribe, accessibilityController.get);
  const applied = useSyncExternalStore(accessibilityController.subscribe, accessibilityController.applied);
  return { prefs, applied, update: accessibilityController.update };
}
