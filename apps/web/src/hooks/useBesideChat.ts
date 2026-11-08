import { useCallback, useEffect, useState } from 'react';
import type { ChatMessage } from '../lib/types.js';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';

const POLL_MS = 1500;

/**
 * Another chat's saved conversation. Reloaded when the chat changes, and while a reply is being written
 * (by this panel or elsewhere) it is re-read every moment so the new text shows up.
 */
export function useBesideChat(chatId: string | null, refreshKey: unknown) {
  const api = useApi();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [title, setTitle] = useState('');
  const [model, setModel] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!chatId) { setMessages([]); setTitle(''); setModel(null); setWorking(false); return; }
    let live = true;
    (async () => {
      try {
        const [loaded, active] = await Promise.all([api.getChat(chatId), api.activeRun(chatId).catch(() => null)]);
        if (!live) return;
        setMessages(loaded.messages); setTitle(loaded.chat.title); setModel(loaded.chat.model); setWorking(Boolean(active));
        if (active) setTimeout(() => { if (live) setTick((n) => n + 1); }, POLL_MS);
      } catch (e) { if (live) setError(errorMessage(e)); }
    })();
    return () => { live = false; };
  }, [api, chatId, refreshKey, tick]);

  /** Sends a message to that chat. It runs in the background; true when it started. */
  const send = useCallback(async (text: string): Promise<boolean> => {
    if (!chatId || !model) { setError(!model ? 'That chat has no model yet. Open it once and pick one.' : null); return false; }
    setError(null);
    try { await api.startRun(chatId, { message: text, model }); setTick((n) => n + 1); return true; }
    catch (e) { setError(errorMessage(e)); return false; }
  }, [api, chatId, model]);

  return { messages, title, error, working, canSend: Boolean(model), send };
}
