import { useCallback, useEffect, useState } from 'react';
import type { ChatSyncInfo } from '../../../shared/types/chatSync.js';

/** One chat's cloud-sync info, kept current by the main process, and the actions the user can take. */
export function useChatSync(sessionName: string) {
  const [info, setInfo] = useState<ChatSyncInfo | null>(null);
  const [confirming, setConfirming] = useState<{ messageCount: number } | null>(null);

  useEffect(() => {
    let live = true;
    setInfo(null); setConfirming(null);
    void window.agentApi.chatSyncInfo(sessionName).then((i) => { if (live) setInfo(i); }).catch(() => undefined);
    const off = window.agentApi.onChatSyncChanged((change) => { if (change.name === sessionName) setInfo(change.info); });
    return () => { live = false; off(); };
  }, [sessionName]);

  const run = useCallback(async (call: () => Promise<ChatSyncInfo>) => { try { setInfo(await call()); } catch { /* the status shows the problem */ } }, []);

  return {
    info,
    confirming,
    /** Step one of turning sync on: look up how much would be uploaded, then ask. */
    askEnable: useCallback(async () => { setConfirming(await window.agentApi.chatSyncPreview(sessionName).catch(() => ({ messageCount: 0 }))); }, [sessionName]),
    cancelEnable: useCallback(() => setConfirming(null), []),
    enable: useCallback(async () => { setConfirming(null); await run(() => window.agentApi.setChatSyncChoice(sessionName, 'cloud')); }, [run, sessionName]),
    disable: useCallback((deleteCloudCopy: boolean) => run(() => window.agentApi.setChatSyncChoice(sessionName, 'device', { deleteCloudCopy })), [run, sessionName]),
    resync: useCallback((mode: 'new-copy' | 'replace') => run(() => window.agentApi.chatSyncResync(sessionName, mode)), [run, sessionName]),
    recover: useCallback((kind: 'retry' | 'take-over') => run(() => (kind === 'retry' ? window.agentApi.chatSyncRetry(sessionName) : window.agentApi.chatSyncTakeOver(sessionName))), [run, sessionName]),
  };
}
