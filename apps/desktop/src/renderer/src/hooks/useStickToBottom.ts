import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DependencyList } from 'react';

const THRESHOLD_PX = 80;

/**
 * Keeps a scroll container pinned to the bottom while content grows, unless the user has scrolled up.
 * Exposes whether to show a "jump to latest" control and a function to jump.
 */
export function useStickToBottom(deps: DependencyList, latestSentId?: string) {
  const ref = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const lastSentId = useRef(latestSentId);
  const [showJump, setShowJump] = useState(false);

  /** Where the container was last pinned: a scroll event is dispatched a frame late, after more may have arrived. */
  const pinnedTop = useRef(0);
  const pin = useCallback((el: HTMLElement) => {
    el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
    pinnedTop.current = el.scrollTop;
  }, []);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < THRESHOLD_PX;
    // Only moving up from where it was pinned is the user leaving the bottom; the late event of our
    // own pin, after the content grew again, is not.
    stuck.current = nearBottom || (stuck.current && el.scrollTop >= pinnedTop.current - 1);
    setShowJump(!stuck.current);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    const newSend = latestSentId !== undefined && lastSentId.current !== latestSentId;
    lastSentId.current = latestSentId;
    if (!el) return;
    if (newSend || stuck.current) {
      // Streaming updates must reach the bottom before scroll events measure it again.
      stuck.current = true;
      pin(el);
      setShowJump(false);
    } else {
      setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight >= THRESHOLD_PX);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, latestSentId]);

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
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [pin]);

  const jumpToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    stuck.current = true;
    setShowJump(false);
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, []);

  return { ref, onScroll, showJump, jumpToBottom };
}
