import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { readStoredNumber, writeStoredNumber } from '../lib/persistedNumber.js';
import { setBrowserViewCover } from '../lib/browserViewCover.js';

interface ResizablePanelOptions {
  /** localStorage key for the chosen size. */
  storageKey: string;
  defaultSize: number;
  min: number;
  /** Largest allowed size right now (e.g. derived from the window). */
  max: () => number;
  /** 'x' resizes width, 'y' resizes height. */
  axis: 'x' | 'y';
  /**
   * +1 when moving the pointer right/down grows the panel (handle on its far edge),
   * -1 when it shrinks it (handle on the near edge, like a right-hand sidebar).
   */
  direction: 1 | -1;
}

/**
 * Drag-to-resize state for a panel, remembered across restarts.
 * Double-click (or Enter on) the handle toggles between the largest size and the
 * previous size. While dragging, the native browser page is hidden so it cannot
 * swallow the pointer. The live size is kept in state; it is written to storage
 * only when a drag ends, on maximize/restore and on keyboard steps.
 */
export function useResizablePanel({
  storageKey,
  defaultSize,
  min,
  max,
  axis,
  direction,
}: ResizablePanelOptions) {
  const clamp = useCallback(
    (value: number) => Math.round(Math.max(min, Math.min(Math.max(min, max()), value))),
    [max, min]
  );
  const [stored, setStored] = useState(() => readStoredNumber(storageKey, defaultSize, min, 10_000));
  const [resizing, setResizing] = useState(false);
  // Re-render on window resize so the clamped size follows the window.
  const [, setWindowTick] = useState(0);
  const drag = useRef<{ start: number; startSize: number } | null>(null);
  /** Latest size set during a drag, persisted when the drag ends. */
  const liveSize = useRef<number | null>(null);
  const restoreSize = useRef<number | null>(null);
  // One cover reason per stored panel; changing the key releases the previous one.
  const coverReason = `resize:${storageKey}`;

  useEffect(() => {
    // A different key is a different remembered panel: load its size and forget per-panel state.
    setStored(readStoredNumber(storageKey, defaultSize, min, 10_000));
    restoreSize.current = null;
    drag.current = null;
    liveSize.current = null;
    setResizing(false);
  }, [defaultSize, min, storageKey]);

  useEffect(() => {
    const onResize = () => setWindowTick((tick) => tick + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Release this key's cover on key change and unmount (e.g. unmounted mid-drag).
  useEffect(() => () => setBrowserViewCover(coverReason, false), [coverReason]);

  const size = clamp(stored);
  const maxSize = clamp(Number.MAX_SAFE_INTEGER);
  const maximized = size >= maxSize;

  /** Show a new size without persisting it (used while dragging). */
  const preview = useCallback(
    (next: number) => {
      const value = clamp(next);
      liveSize.current = value;
      setStored(value);
    },
    [clamp]
  );

  /** Show and remember a new size. */
  const commit = useCallback(
    (next: number) => {
      const value = clamp(next);
      setStored(value);
      writeStoredNumber(storageKey, value);
    },
    [clamp, storageKey]
  );

  const toggleMaximize = useCallback(() => {
    if (maximized) {
      commit(restoreSize.current ?? defaultSize);
      restoreSize.current = null;
    } else {
      restoreSize.current = size;
      commit(Number.MAX_SAFE_INTEGER);
    }
  }, [commit, defaultSize, maximized, size]);

  const end = useCallback(() => {
    if (!drag.current) return;
    drag.current = null;
    if (liveSize.current !== null) writeStoredNumber(storageKey, liveSize.current);
    liveSize.current = null;
    setResizing(false);
    setBrowserViewCover(coverReason, false);
  }, [coverReason, storageKey]);

  const handleProps = {
    role: 'separator' as const,
    'aria-orientation': (axis === 'x' ? 'vertical' : 'horizontal') as 'vertical' | 'horizontal',
    'aria-valuemin': min,
    'aria-valuemax': maxSize,
    'aria-valuenow': size,
    tabIndex: 0,
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { start: axis === 'x' ? event.clientX : event.clientY, startSize: size };
      liveSize.current = null;
      restoreSize.current = null;
      setResizing(true);
      setBrowserViewCover(coverReason, true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (!drag.current) return;
      const position = axis === 'x' ? event.clientX : event.clientY;
      preview(drag.current.startSize + (position - drag.current.start) * direction);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onDoubleClick: toggleMaximize,
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const grow = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
      if (event.key === 'Enter') {
        event.preventDefault();
        toggleMaximize();
      } else if (grow.includes(event.key)) {
        event.preventDefault();
        const forward = event.key === grow[1] ? 1 : -1;
        commit(size + forward * direction * 24);
      }
    },
  };

  return { size, resizing, maximized, toggleMaximize, handleProps };
}
