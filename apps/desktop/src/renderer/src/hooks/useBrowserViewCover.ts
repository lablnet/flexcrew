import { useEffect, useSyncExternalStore } from 'react';
import { useAppCovered } from './useAppCovered.js';
import {
  isBrowserViewCovered,
  setBrowserViewCover,
  subscribeBrowserViewCover,
} from '../lib/browserViewCover.js';

/** Hide native pages beneath app dialogs as well as transient menus and drags. */
export function useBrowserViewCovered(): boolean {
  const appCovered = useAppCovered();
  const transientCovered = useSyncExternalStore(subscribeBrowserViewCover, isBrowserViewCovered);
  // Native views sit above every DOM z-index. Observe dialogs centrally so new
  // overlays cannot accidentally leave the page drawing over their content.
  return appCovered || transientCovered;
}

/** Hide the native browser page while `active` (e.g. a menu that overlaps it is open). */
export function useCoverBrowserView(reason: string, active: boolean): void {
  useEffect(() => {
    setBrowserViewCover(reason, active);
    return () => setBrowserViewCover(reason, false);
  }, [active, reason]);
}
