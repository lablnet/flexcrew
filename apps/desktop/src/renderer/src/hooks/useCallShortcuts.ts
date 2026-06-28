import { useEffect, useRef } from 'react';

interface CallShortcutOptions {
  /** Only active while the full-screen call view is shown. */
  enabled: boolean;
  /** Esc closes the screen picker first instead of docking the call. */
  isPickerOpen: () => boolean;
  onMinimize: () => void;
  onToggleMute: () => void;
  /** Space interrupts FlexCrew while it's answering (set only when interrupting is possible). */
  onInterrupt?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

/** Space on a focused button already "clicks" it, so it must not also interrupt. */
function isActivatableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'BUTTON' || el.tagName === 'SELECT' || el.getAttribute?.('role') === 'button');
}

/**
 * Call keyboard shortcuts (outside text fields): M toggles mute, Space interrupts FlexCrew while it
 * answers, Esc docks the call to the floating bar.
 */
export function useCallShortcuts({ enabled, isPickerOpen, onMinimize, onToggleMute, onInterrupt }: CallShortcutOptions): void {
  const latest = useRef({ isPickerOpen, onMinimize, onToggleMute, onInterrupt });
  latest.current = { isPickerOpen, onMinimize, onToggleMute, onInterrupt };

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
      } else if (
        e.code === 'Space' &&
        latest.current.onInterrupt &&
        !e.repeat &&
        !isEditableTarget(e.target) &&
        !isActivatableTarget(e.target) &&
        !e.metaKey && !e.ctrlKey && !e.altKey
      ) {
        e.preventDefault();
        latest.current.onInterrupt();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
