import { useEffect, useRef } from 'react';

interface CallShortcutOptions {
  /** Only active while the full-screen call view is shown. */
  enabled: boolean;
  /** Esc closes the screen picker first instead of docking the call. */
  isPickerOpen: () => boolean;
  onMinimize: () => void;
  onToggleMute: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Call keyboard shortcuts: M toggles mute (outside text fields), Esc docks the call to the floating bar. */
export function useCallShortcuts({ enabled, isPickerOpen, onMinimize, onToggleMute }: CallShortcutOptions): void {
  const latest = useRef({ isPickerOpen, onMinimize, onToggleMute });
  latest.current = { isPickerOpen, onMinimize, onToggleMute };

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (e.key === 'Escape' && !latest.current.isPickerOpen()) {
        e.preventDefault();
        latest.current.onMinimize();
      } else if (!isEditableTarget(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        latest.current.onToggleMute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
