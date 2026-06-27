import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { clearStoredNumber, readStoredNumber, writeStoredNumber } from '../lib/persistedNumber.js';

interface UseSplitPaneResizeOptions {
  initialWidth: number;
  minWidth: number;
  maxWidth: number;
  /** When set, the width is remembered across launches. */
  storageKey?: string;
}

/** Headless horizontal split-pane drag-resize controller with double-click reset. */
export function useSplitPaneResize({
  initialWidth,
  minWidth,
  maxWidth,
  storageKey,
}: UseSplitPaneResizeOptions) {
  const [width, setWidth] = useState(() => readStoredNumber(storageKey, initialWidth, minWidth, maxWidth));
  const [isResizing, setIsResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);
  const widthRef = useRef(width);
  widthRef.current = width;

  const onPointerDown = useCallback(
    (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      dragRef.current = { startX: e.clientX, startWidth: width };
      setIsResizing(true);
    },
    [width],
  );

  const onDoubleClick = useCallback(() => {
    setWidth(initialWidth);
    clearStoredNumber(storageKey);
  }, [initialWidth, storageKey]);

  useEffect(() => {
    if (!isResizing) return;

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const handleMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const next = drag.startWidth + (e.clientX - drag.startX);
      setWidth(Math.max(minWidth, Math.min(maxWidth, Math.round(next))));
    };

    const handleEnd = () => {
      dragRef.current = null;
      // Persist once per drag, not on every pointer move.
      writeStoredNumber(storageKey, widthRef.current);
      setIsResizing(false);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', handleEnd);

    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleEnd);
      window.removeEventListener('pointercancel', handleEnd);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
    };
  }, [isResizing, minWidth, maxWidth, storageKey]);

  return {
    width,
    isResizing,
    onPointerDown,
    onDoubleClick,
  };
}
