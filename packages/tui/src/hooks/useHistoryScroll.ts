import { useState, useEffect, useRef, useCallback } from 'react';
import { useInput } from 'ink';
import { useMouseScroll } from './useMouseScroll.js';

interface UseHistoryScrollOptions {
  lineCount: number;
  viewportHeight: number;
  blockCount: number;
}

export function useHistoryScroll({ lineCount, viewportHeight, blockCount }: UseHistoryScrollOptions) {
  const [scrollOffset, setScrollOffset] = useState(0);
  const contentVersion = useRef('');
  const prevBlockCount = useRef(blockCount);

  const maxScroll = Math.max(0, lineCount - viewportHeight);
  const clampedOffset = Math.min(scrollOffset, maxScroll);

  useEffect(() => {
    if (blockCount > prevBlockCount.current) {
      setScrollOffset(0);
    }
    prevBlockCount.current = blockCount;
  }, [blockCount]);

  const applyScrollDelta = useCallback(
    (delta: number) => {
      setScrollOffset((prev) => {
        const next = prev + delta;
        return Math.max(0, Math.min(maxScroll, next));
      });
    },
    [maxScroll]
  );

  useMouseScroll({
    linesPerTick: 3,
    onScroll: applyScrollDelta,
  });

  useInput((_input, key) => {
    const pageStep = Math.max(3, Math.floor(viewportHeight / 2));

    if (key.pageUp || (key.ctrl && key.upArrow) || _input === '[') {
      applyScrollDelta(pageStep);
      return;
    }

    if (key.pageDown || (key.ctrl && key.downArrow) || _input === ']') {
      applyScrollDelta(-pageStep);
      return;
    }

    if (key.shift && key.upArrow) {
      applyScrollDelta(1);
      return;
    }

    if (key.shift && key.downArrow) {
      applyScrollDelta(-1);
    }
  });

  const markContentVersion = useCallback((version: string) => {
    const wasAtBottom = scrollOffset === 0;
    const contentChanged = version !== contentVersion.current;
    contentVersion.current = version;

    if (contentChanged && wasAtBottom) {
      setScrollOffset(0);
    }
  }, [scrollOffset]);

  useEffect(() => {
    if (scrollOffset > maxScroll) {
      setScrollOffset(maxScroll);
    }
  }, [scrollOffset, maxScroll]);

  return {
    clampedOffset,
    maxScroll,
    markContentVersion,
  };
}