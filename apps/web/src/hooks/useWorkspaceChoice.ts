import { useState } from 'react';
import type { Chat, Workspace } from '../lib/types.js';

/**
 * Which workspace a chat uses. Existing chats persist the choice on the server; for a new chat the choice
 * is held locally until the first message creates the chat.
 */
export function useWorkspaceChoice(chat: Chat | null, workspaces: readonly Workspace[], chatId: string | undefined, persist: (workspaceId: string | null) => void) {
  const [pending, setPending] = useState('');
  const stored = chat?.workspaceId ?? '';
  const known = workspaces.some((workspace) => workspace.id === (chatId ? stored : pending));
  const value = chatId ? (known || !stored ? stored : '') : (known ? pending : '');
  return {
    value,
    onChange: (next: string) => { if (chatId) persist(next || null); else setPending(next); },
  };
}
