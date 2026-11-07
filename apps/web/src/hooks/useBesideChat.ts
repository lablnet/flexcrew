import { useEffect, useState } from 'react';
import type { ChatMessage } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

/** Another chat's saved conversation, read-only. Refreshed when the chat changes or `refreshKey` does. */
export function useBesideChat(chatId: string | null, refreshKey: unknown) {
  const api = useApi();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!chatId) { setMessages([]); setTitle(''); return; }
    let live = true;
    setError(null);
    api.getChat(chatId).then((r) => { if (live) { setMessages(r.messages); setTitle(r.chat.title); } })
      .catch((e) => { if (live) setError(errorMessage(e)); });
    return () => { live = false; };
  }, [api, chatId, refreshKey]);

  return { messages, title, error };
}
