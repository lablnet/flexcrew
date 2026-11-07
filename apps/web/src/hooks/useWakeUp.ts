import { useCallback, useEffect, useState } from 'react';
import { useApi } from './useApi.js';

export interface PendingWakeUp { id: string; note: string; dueAt: string }
const POLL_MS = 20_000;

/** The wake-up the agent set for this chat (if any): checked when the chat opens or a reply ends, and while one waits. */
export function useWakeUp(chatId: string | undefined, processing: boolean) {
  const api = useApi();
  const [wakeUp, setWakeUp] = useState<PendingWakeUp | null>(null);

  const refresh = useCallback(async () => {
    if (!chatId) { setWakeUp(null); return; }
    try { setWakeUp(await api.getWakeUp(chatId)); } catch { setWakeUp(null); }
  }, [api, chatId]);

  useEffect(() => { if (!processing) void refresh(); }, [processing, refresh]);
  useEffect(() => {
    if (!wakeUp) return undefined;
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [wakeUp, refresh]);

  const cancel = useCallback(async () => {
    if (!chatId) return;
    await api.cancelWakeUp(chatId).catch(() => undefined);
    setWakeUp(null);
  }, [api, chatId]);

  return { wakeUp, cancel };
}
