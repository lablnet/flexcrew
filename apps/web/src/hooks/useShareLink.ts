import { useCallback, useEffect, useState } from 'react';
import { useApi } from './useApi.js';
import { errorMessage } from './useAsync.js';
import { shareUrl } from '../lib/shareLink.js';

/** The read-only link of one chat: load it, turn it on, turn it off. */
export function useShareLink(chatId: string | undefined) {
  const api = useApi();
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setToken(null);
    setError(null);
    if (!chatId) return;
    let live = true;
    api.chatShare(chatId).then(({ share }) => { if (live) setToken(share?.token ?? null); }).catch(() => undefined);
    return () => { live = false; };
  }, [api, chatId]);

  const act = useCallback(async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, []);

  return {
    url: token ? shareUrl(window.location.origin, token) : null,
    busy,
    error,
    enable: () => chatId ? act(async () => setToken((await api.shareChat(chatId)).token)) : Promise.resolve(),
    disable: () => chatId ? act(async () => { await api.unshareChat(chatId); setToken(null); }) : Promise.resolve(),
  };
}
