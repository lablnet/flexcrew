import { useEffect, type RefObject } from 'react';
import { getReadAloudPlayer, readAloudKey } from '../lib/voice/readAloud.js';
import {
  clearReadAloudHighlight,
  rangeForSentence,
  revealRangeIfHidden,
  showReadAloudHighlight,
  supportsTextHighlights,
} from '../lib/voice/textHighlight.js';
import { smoothScroll } from '../lib/accessibility/accessibilityController.js';

/**
 * Highlights the sentence being read aloud inside a rendered message (karaoke-style).
 *
 * Uses the CSS Custom Highlight API so the rendered markdown is never modified. It subscribes to
 * the player directly instead of through React state: sentence changes repaint only the highlight
 * and never re-render the message. Does nothing where the API is unavailable.
 *
 * @param containerRef element holding the rendered message body
 * @param text the message text passed to Read aloud (identifies the message)
 */
export function useReadAloudHighlight(containerRef: RefObject<HTMLElement | null>, text: string): void {
  useEffect(() => {
    if (!supportsTextHighlights()) return;
    const player = getReadAloudPlayer();
    const key = readAloudKey(text);
    let shownIndex: number | null = null;
    let highlight: Highlight | null = null;

    const clear = () => {
      if (highlight) clearReadAloudHighlight(highlight);
      highlight = null;
    };

    const update = () => {
      const snapshot = player.getSnapshot();
      const index = snapshot.activeKey === key ? snapshot.sentenceIndex : null;
      if (index === shownIndex) return;
      shownIndex = index;
      const container = containerRef.current;
      const range = index === null || !container ? null : rangeForSentence(container, snapshot.sentences, index);
      if (!range) {
        clear();
        return;
      }
      highlight = showReadAloudHighlight(range);
      revealRangeIfHidden(range, smoothScroll());
    };

    update();
    const unsubscribe = player.subscribe(update);
    return () => {
      unsubscribe();
      clear();
    };
  }, [containerRef, text]);
}
