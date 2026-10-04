import { useEffect, useState } from 'react';
import { COVERING_SELECTOR } from '../lib/pendingPrompts.js';

/**
 * Whether a dialog or full-screen layer covers the app right now (`COVERING_SELECTOR`). Watched
 * on the DOM, so every dialog counts without each one reporting itself. The app's own prompt
 * dialog counts too, so a prompt shown as a dialog stays one until it is answered.
 */
export function useAppCovered(): boolean {
  const [covered, setCovered] = useState(false);
  useEffect(() => {
    const check = () => setCovered(document.querySelector(COVERING_SELECTOR) !== null);
    check();
    const observer = new MutationObserver(check);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-state', 'aria-modal', 'role', 'data-covers-app'] });
    return () => observer.disconnect();
  }, []);
  return covered;
}
