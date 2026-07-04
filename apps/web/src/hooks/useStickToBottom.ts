import { useCallback, useEffect, useRef, type RefObject } from 'react';

const NEAR_BOTTOM_PX = 120;

/**
 * Keeps a scroll container pinned to the bottom while content grows (streaming), unless the user has
 * scrolled up to read; scrolling back near the bottom resumes following.
 */
export function useStickToBottom<T extends HTMLElement>(dependency: unknown): RefObject<T | null> {
  const ref = useRef<T | null>(null);
  const following = useRef(true);

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [onScroll]);

  useEffect(() => {
    const el = ref.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
  }, [dependency]);

  return ref;
}
