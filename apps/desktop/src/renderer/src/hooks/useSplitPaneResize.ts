import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

interface UseSplitPaneResizeOptions {
  initialWidth: number;
  minWidth: number;
  maxWidth: number;
}

/** Headless horizontal split-pane drag-resize controller with double-click reset. */
export function useSplitPaneResize({
  initialWidth,
  minWidth,
  maxWidth,
}: UseSplitPaneResizeOptions) {
  const [width, setWidth] = useState(initialWidth);
  const [isResizing, setIsResizing] = useState(false);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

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
  }, [initialWidth]);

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
  }, [isResizing, minWidth, maxWidth]);

  return {
    width,
    isResizing,
    onPointerDown,
    onDoubleClick,
  };
}
