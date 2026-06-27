import { useEffect, type RefObject } from 'react';

/** Grows a textarea to fit its content (up to `maxPx`) whenever `value` changes. */
export function useAutosizeTextarea(ref: RefObject<HTMLTextAreaElement | null>, value: string, maxPx = 320): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
  }, [ref, value, maxPx]);
}
