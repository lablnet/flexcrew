import { useEffect } from 'react';

export interface GlobalShortcutHandlers {
  onTogglePalette: () => void;
  onToggleSidebar: () => void;
  onOpenSettings: () => void;
  onNewChat: () => void;
}

/** Desktop-parity global keyboard shortcuts (⌘K, ⌘B, ⌘,, ⇧⌘N). */
export function useGlobalShortcuts(handlers: GlobalShortcutHandlers): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        handlers.onTogglePalette();
      } else if (key === 'b' && !event.shiftKey) {
        event.preventDefault();
        handlers.onToggleSidebar();
      } else if (event.key === ',') {
        event.preventDefault();
        handlers.onOpenSettings();
      } else if (key === 'n' && event.shiftKey) {
        event.preventDefault();
        handlers.onNewChat();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handlers]);
}
