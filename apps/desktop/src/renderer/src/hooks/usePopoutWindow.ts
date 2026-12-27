import { useEffect, useRef, useState } from 'react';
import { MIRRORED_ROOT_ATTRIBUTES, popoutFeatures } from '../lib/popout.js';

/** Whether a node of the document head carries styles (a stylesheet link or a style element). */
const isStyleNode = (node: Node): node is HTMLElement => node instanceof HTMLElement && (node.tagName === 'STYLE' || (node.tagName === 'LINK' && node.getAttribute('rel') === 'stylesheet'));

/**
 * Copy the main window's styles and theme into the pop-out document and keep both in step. Styles
 * added later (Monaco adds its own, and rewrites its token colours, when an editor is first
 * created or the theme changes) are copied too; a style that changes is copied again.
 */
function mirrorAppearance(popup: Window): () => void {
  const source = document;
  const target = popup.document;
  const copies = new Map<Node, Node>();
  const copyStyle = (node: HTMLElement) => {
    const clone = node.cloneNode(true);
    copies.set(node, clone);
    target.head.appendChild(clone);
  };
  for (const node of Array.from(source.head.children)) if (isStyleNode(node)) copyStyle(node);
  const copyRootAttributes = () => {
    for (const name of MIRRORED_ROOT_ATTRIBUTES) {
      const value = source.documentElement.getAttribute(name);
      if (value === null) target.documentElement.removeAttribute(name);
      else target.documentElement.setAttribute(name, value);
    }
    // The default text size follows the room in a window, and a pop-out is small by design: a pane keeps
    // the size it has in the app instead of shrinking when it moves out.
    target.documentElement.style.fontSize = getComputedStyle(source.documentElement).fontSize;
    target.body.className = source.body.className;
    target.body.setAttribute('style', source.body.getAttribute('style') ?? '');
  };
  copyRootAttributes();
  // A theme change in the main window (a custom theme, light and dark) follows into the pop-out.
  const observer = new MutationObserver(copyRootAttributes);
  observer.observe(source.documentElement, { attributes: true, attributeFilter: [...MIRRORED_ROOT_ATTRIBUTES] });
  observer.observe(source.body, { attributes: true });
  // The size also changes with the main window's size, which changes no attribute.
  window.addEventListener('resize', copyRootAttributes);
  const styles = new MutationObserver(records => {
    const changed = new Set<HTMLElement>();
    for (const record of records) {
      if (record.type === 'childList' && record.target === source.head) {
        for (const node of Array.from(record.addedNodes)) if (isStyleNode(node) && !copies.has(node)) copyStyle(node);
        for (const node of Array.from(record.removedNodes)) {
          const clone = copies.get(node);
          if (clone) { clone.parentNode?.removeChild(clone); copies.delete(node); }
        }
      } else {
        // The text of a style element changed (children of the element, or its characters).
        const owner = record.target instanceof HTMLElement ? record.target : record.target.parentElement;
        const style = owner?.closest('style');
        if (style && copies.has(style)) changed.add(style);
      }
    }
    for (const style of changed) {
      const clone = copies.get(style) as HTMLElement | undefined;
      if (clone) clone.textContent = style.textContent;
    }
  });
  styles.observe(source.head, { childList: true, subtree: true, characterData: true });
  return () => { observer.disconnect(); styles.disconnect(); window.removeEventListener('resize', copyRootAttributes); };
}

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
  // The latest callback, so a parent that passes a new function each render never reopens the window.
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;

  useEffect(() => {
    const popup = window.open('./popout.html', '_blank', popoutFeatures());
    if (!popup) {
      closedRef.current();
      return;
    }
    let finished = false;
    let stopMirroring: (() => void) | undefined;
    const timers: number[] = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach(id => window.clearInterval(id));
      stopMirroring?.();
      // A window that never showed our page (or is still open after we gave up) must not stay on screen.
      if (!popup.closed) popup.close();
      setContainer(null);
      closedRef.current();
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
      timers.forEach(id => window.clearInterval(id));
      stopMirroring?.();
      closePopup();
    };
    // The window is opened once per mount; title and callback changes must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return container;
}
