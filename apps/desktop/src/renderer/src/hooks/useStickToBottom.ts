import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';

const THRESHOLD_PX = 80;

/**
 * Keeps a scroll container pinned to the bottom while content grows, unless the user has scrolled up.
 * Exposes whether to show a "jump to latest" control and a function to jump.
 */
export function useStickToBottom(deps: DependencyList) {
  const ref = useRef<HTMLDivElement>(null);
  const stuck = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const behavior = (): ScrollBehavior =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < THRESHOLD_PX;
    stuck.current = nearBottom;
    setShowJump(!nearBottom);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (el && stuck.current) el.scrollTo({ top: el.scrollHeight, behavior: behavior() });
    else if (el) setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight >= THRESHOLD_PX);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  const jumpToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    stuck.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: behavior() });
  }, []);

  return { ref, onScroll, showJump, jumpToBottom };
}
