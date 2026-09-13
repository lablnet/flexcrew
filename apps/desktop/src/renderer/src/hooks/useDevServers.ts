import { useCallback, useEffect, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { useLatestRequest } from './useLatestRequest.js';
import type { PreviewInfo } from '@flexcrew/core/services/preview/DevServerManager.js';

/**
 * The open chat's dev servers (started by the agent with `preview_start`) and Stop for one of
 * them. Read every two seconds only while `active`, so a hidden pane polls nothing.
 */
export function useDevServers(active = true) {
  const [servers, setServers] = useState<PreviewInfo[]>([]);
  const [stopping, setStopping] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  // A slow older answer must not replace a newer one (a poll that returns after Stop would bring the server back).
  const requests = useLatestRequest();

  const refresh = useCallback(async () => {
    const current = requests.begin();
    try {
      const next = await window.agentApi.listDevServers();
      if (!current()) return;
      setServers(next);
      setError(null);
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The dev servers could not be listed.'));
    }
  }, [requests]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [active, refresh]);

  const stop = useCallback(async (name: string) => {
    const current = requests.begin();
    setStopping(name);
    try {
      const next = await window.agentApi.stopDevServer(name);
      if (current()) { setServers(next); setError(null); }
    } catch (failure) {
      if (current()) setError(ipcErrorMessage(failure, 'The server could not be stopped.'));
    } finally {
      setStopping(null);
    }
  }, [requests]);

  return { servers, stopping, stop, error };
}
