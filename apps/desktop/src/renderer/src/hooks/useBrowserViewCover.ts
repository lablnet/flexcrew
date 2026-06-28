import { useEffect, useSyncExternalStore } from 'react';
import {
  isBrowserViewCovered,
  setBrowserViewCover,
  subscribeBrowserViewCover,
} from '../lib/browserViewCover.js';

/** True while anything has asked for the native browser page to be hidden. */
export function useBrowserViewCovered(): boolean {
  return useSyncExternalStore(subscribeBrowserViewCover, isBrowserViewCovered);
}

/** Hide the native browser page while `active` (e.g. a menu that overlaps it is open). */
export function useCoverBrowserView(reason: string, active: boolean): void {
  useEffect(() => {
    setBrowserViewCover(reason, active);
    return () => setBrowserViewCover(reason, false);
  }, [active, reason]);
}
