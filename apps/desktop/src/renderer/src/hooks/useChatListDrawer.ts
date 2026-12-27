import { useCallback, useEffect, useRef, useState } from 'react';

/** Menus and dialogs opened from the list are drawn elsewhere in the page; using one is not a click away from the drawer. */
const OVERLAYS = '[role="menu"], [role="dialog"], [role="alertdialog"]';

/**
 * The chat list drawn over the page, for a window with no room for it beside the page. It closes on a
 * click elsewhere, on Escape, and by itself once the list fits beside the page again (`available` false).
 */
export function useChatListDrawer(available: boolean) {
  const [wanted, setWanted] = useState(false);
  /** The rail and the drawer: a click on the rail's own toggle must not close it first and open it again. */
  const ref = useRef<HTMLDivElement>(null);
  const open = wanted && available;
  const close = useCallback(() => setWanted(false), []);
  const toggle = useCallback(() => setWanted(value => !value), []);

  useEffect(() => { if (!available) setWanted(false); }, [available]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!ref.current?.contains(target) && !target.closest?.(OVERLAYS)) close();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !document.querySelector(OVERLAYS)) close(); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open, close]);

  return { ref, open, close, toggle };
}
