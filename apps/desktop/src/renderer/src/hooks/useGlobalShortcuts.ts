import { useEffect } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';

const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

/** Maps a keyboard event to an app command, or null. Pure so it can be tested. */
export function shortcutFor(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>, mac = isMac) {
  const mod = mac ? event.metaKey : event.ctrlKey;
  if (!mod || event.altKey || event.shiftKey) return null;
  switch (event.key.toLowerCase()) {
    case 'b': return { type: 'toggle-chats' } as const;
    case ',': return { type: 'open-settings' } as const;
    case 'k': return { type: 'open-palette' } as const;
    default: return null;
  }
}

/** ⌘B toggles the chats panel, ⌘, opens Settings, ⌘K opens the command palette (Ctrl on Windows/Linux). */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const command = shortcutFor(event);
      if (!command) return;
      event.preventDefault();
      dispatchAppCommand(command);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
