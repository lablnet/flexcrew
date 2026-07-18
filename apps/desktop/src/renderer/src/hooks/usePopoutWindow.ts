import { useEffect, useState } from 'react';
import { MIRRORED_ROOT_ATTRIBUTES, popoutFeatures } from '../lib/popout.js';

/** Copy the main window's styles and theme into the pop-out document, and keep the theme in step. */
function mirrorAppearance(popup: Window): () => void {
  const source = document;
  const target = popup.document;
  for (const node of Array.from(source.head.querySelectorAll('link[rel="stylesheet"], style'))) {
    target.head.appendChild(node.cloneNode(true));
  }
  const copyRootAttributes = () => {
    for (const name of MIRRORED_ROOT_ATTRIBUTES) {
      const value = source.documentElement.getAttribute(name);
      if (value === null) target.documentElement.removeAttribute(name);
      else target.documentElement.setAttribute(name, value);
    }
    target.body.className = source.body.className;
    target.body.setAttribute('style', source.body.getAttribute('style') ?? '');
  };
  copyRootAttributes();
  // A theme change in the main window (a custom theme, light and dark) follows into the pop-out.
  const observer = new MutationObserver(copyRootAttributes);
  observer.observe(source.documentElement, { attributes: true, attributeFilter: [...MIRRORED_ROOT_ATTRIBUTES] });
  observer.observe(source.body, { attributes: true });
  return () => observer.disconnect();
}

/**
 * A window of its own for one pane. The pane is still drawn by this window's React (a portal into
 * the new document), so it keeps talking to the app exactly as it did in the dock. Returns the
 * element to draw into, or null while the window is opening. `onClosed` runs once when the window
 * goes away (closed by the user, blocked from opening, or because this window is closing).
 */
/** Whether the new window already shows our bundled page (it starts as a blank page and then navigates). */
function loadedPage(popup: Window): HTMLElement | null {
  try {
    return popup.document.getElementById('popout-root');
  } catch {
    return null;
  }
}

const POLL_MS = 50;
const CLOSE_POLL_MS = 400;
const GIVE_UP_MS = 10_000;

/**
 * A window of its own for one pane. The pane is still drawn by this window's React (a portal into
 * the new document), so it keeps talking to the app exactly as it did in the dock. Returns the
 * element to draw into, or null while the window is opening. `onClosed` runs once when the window
 * goes away (closed by the user, blocked from opening, or because this window is closing).
 */
export function usePopoutWindow(title: string, onClosed: () => void): HTMLElement | null {
  const [container, setContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const popup = window.open('./popout.html', '_blank', popoutFeatures());
    if (!popup) {
      onClosed();
      return;
    }
    let finished = false;
    let stopMirroring: (() => void) | undefined;
    const timers: number[] = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach(window.clearInterval);
      stopMirroring?.();
      setContainer(null);
      onClosed();
    };
    // The window starts blank and then loads the page, and the blank page's own "page hide" must not
    // count as closing; so wait for the real page, and notice a closed window by asking it.
    const started = Date.now();
    const waitForPage = window.setInterval(() => {
      if (finished) return;
      if (popup.closed || Date.now() - started > GIVE_UP_MS) { finish(); return; }
      const root = loadedPage(popup);
      if (!root) return;
      window.clearInterval(waitForPage);
      popup.document.title = title;
      stopMirroring = mirrorAppearance(popup);
      root.className = 'h-screen';
      setContainer(root);
    }, POLL_MS);
    timers.push(waitForPage);
    timers.push(window.setInterval(() => { if (popup.closed) finish(); }, CLOSE_POLL_MS));
    const closePopup = () => { if (!popup.closed) popup.close(); };
    window.addEventListener('beforeunload', closePopup);
    return () => {
      window.removeEventListener('beforeunload', closePopup);
      finished = true;
      timers.forEach(window.clearInterval);
      stopMirroring?.();
      closePopup();
    };
    // The window is opened once per mount; title and callback changes must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return container;
}
