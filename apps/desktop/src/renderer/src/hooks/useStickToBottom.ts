import { useCallback, useLayoutEffect, useRef, useState, type DependencyList } from 'react';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';

const THRESHOLD_PX = 80;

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

  const onScroll = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < THRESHOLD_PX;
    stuck.current = nearBottom;
    setShowJump(!nearBottom);
  }, []);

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
      el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
      setShowJump(false);
    } else {
      setShowJump(el.scrollHeight - el.scrollTop - el.clientHeight >= THRESHOLD_PX);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, latestSentId, enabled]);

  const jumpToBottom = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    stuck.current = true;
    setShowJump(false);
    el.scrollTo({ top: el.scrollHeight, behavior: smoothScroll() });
  }, []);

  return { ref, onScroll, showJump, jumpToBottom };
}
