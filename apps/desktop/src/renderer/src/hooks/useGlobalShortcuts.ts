import { useEffect } from 'react';
import { dispatchAppCommand } from '../lib/appCommands.js';

const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac');

/** Maps a keyboard event to an app command, or null. Pure so it can be tested. */
export function shortcutFor(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>, mac = isMac) {
  const mod = mac ? event.metaKey : event.ctrlKey;
  if (!mod || event.altKey) return null;
  const key = event.key.toLowerCase();
  // Panes beside the chat (they do nothing outside a Code or Cowork chat).
  if (event.shiftKey) {
    switch (key) {
      case 'd': return { type: 'open-changes' } as const;
      case 'e': return { type: 'open-pane', pane: 'files' } as const;
      case 't': return { type: 'open-pane', pane: 'tasks' } as const;
      default: return null;
    }
  }
  switch (key) {
    case 'b': return { type: 'toggle-chats' } as const;
    case ',': return { type: 'open-settings' } as const;
    case 'k': return { type: 'open-palette' } as const;
    default: return null;
  }
}

/** ⌘B toggles the chats panel, ⌘, opens Settings, ⌘K opens the command palette, ⇧⌘D / ⇧⌘E / ⇧⌘T open Changes, Files and Tasks (Ctrl on Windows/Linux). */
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
