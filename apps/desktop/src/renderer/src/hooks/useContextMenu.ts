import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { nextRovingIndex } from '../lib/roving.js';
import { useDismissOnOutsideClick } from './useDismissOnOutsideClick.js';

const MARGIN = 8;

/**
 * Behaviour for a popup menu anchored at a point: keeps it inside the window, focuses the first
 * enabled item, closes on outside click / Escape, moves focus with the arrow keys (and Home/End), and
 * returns focus to whatever had it before the menu opened.
 */
export function useContextMenu(x: number, y: number, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: x, top: y });
  const opener = useRef<HTMLElement | null>(null);
  useDismissOnOutsideClick(ref, true, onClose);

  // Measure after render, then clamp so the menu never overflows the viewport.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!opener.current) opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const { width, height } = el.getBoundingClientRect();
    setPosition({
      left: Math.max(MARGIN, Math.min(x, window.innerWidth - width - MARGIN)),
      top: Math.max(MARGIN, Math.min(y, window.innerHeight - height - MARGIN)),
    });
    el.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
  }, [x, y]);

  // Give focus back to the opener on close, unless something else (e.g. an inline rename field)
  // has already taken it, so keyboard users don't lose their place.
  useEffect(() => () => {
    const active = document.activeElement;
    if (!active || active === document.body) opener.current?.focus?.();
  }, []);

  const onKeyDown = (event: KeyboardEvent) => {
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const target = nextRovingIndex(event.key, buttons.indexOf(document.activeElement as HTMLButtonElement), buttons.length);
    if (target === null) return;
    // Left/Right don't navigate a vertical menu.
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') return;
    event.preventDefault();
    buttons[target]?.focus();
  };

  return { ref, position, onKeyDown };
}
