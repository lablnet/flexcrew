import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DependencyList } from 'react';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';

const THRESHOLD_PX = 80;
/** How long after the user's own wheel, touch, key or pointer input a scroll counts as theirs. */
const USER_SCROLL_MS = 800;

/**
 * Keeps a scroll container pinned to the bottom while content grows, unless the user has scrolled up.
 * With `enabled` off (a start screen, which is read from its top) the container is left at the top.
 * Exposes whether to show a "jump to latest" control and a function to jump.
 */
export function useStickToBottom(deps: DependencyList, latestSentId?: string, enabled = true) {
  const ref = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const lastSentId = useRef(latestSentId);
  const [showJump, setShowJump] = useState(false);

  /** Where the container was last pinned: a scroll event is dispatched a frame late, after more may have arrived. */
  const pinnedTop = useRef(0);
  /** When the user last touched the container: only their own scrolling leaves the bottom. */
  const userAt = useRef(Number.NEGATIVE_INFINITY);
  const pin = useCallback((el: HTMLElement) => {
    el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
    pinnedTop.current = el.scrollTop;
  }, []);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < THRESHOLD_PX;
    // Only the user moving up from where it was pinned leaves the bottom. A scroll nobody asked for
    // (the late event of our own pin, the browser moving the view when the window or the content
    // above changed size) never does.
    const byUser = performance.now() - userAt.current < USER_SCROLL_MS;
    stuck.current = nearBottom || (stuck.current && (!byUser || el.scrollTop >= pinnedTop.current - 1));
    if (stuck.current && !nearBottom && !byUser) pin(el);
    setShowJump(!stuck.current);
  }, [pin]);

  useLayoutEffect(() => {
    const el = ref.current;
    const newSend = latestSentId !== undefined && lastSentId.current !== latestSentId;
    lastSentId.current = latestSentId;
    if (!el) return;
    if (!enabled) {
      stuck.current = true;
      el.scrollTo({ top: 0, behavior: 'instant' });
      setShowJump(false);
    } else if (newSend || stuck.current) {
      // Streaming updates must reach the bottom before scroll events measure it again.
      stuck.current = true;
      pin(el);
      setShowJump(false);
    } else {
      setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight >= THRESHOLD_PX);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, latestSentId, enabled]);

  // The container can change size after the content did (a window growing to fit it), and a hidden
  // window gets no resize callbacks until it shows again: stay pinned through both.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const repin = () => {
      if (stuck.current) pin(el);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(repin);
    observer?.observe(el);
    const onVisible = () => {
      if (document.visibilityState === 'visible') repin();
    };
    document.addEventListener('visibilitychange', onVisible);
    const touched = () => {
      userAt.current = performance.now();
    };
    const inputs = ['wheel', 'touchstart', 'touchmove', 'keydown', 'pointerdown'] as const;
    for (const name of inputs) el.addEventListener(name, touched, { passive: true });
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
      for (const name of inputs) el.removeEventListener(name, touched);
    };
  }, [pin]);

  const jumpToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    stuck.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: smoothScroll() });
  }, []);

  return { ref, onScroll, showJump, jumpToBottom };
}
