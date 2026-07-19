import { useCallback, useEffect, useState } from 'react';
import type { PreviewInfo } from '@flexcrew/core/services/preview/DevServerManager.js';

/**
 * The open chat's dev servers (started by the agent with `preview_start`) and Stop for one of
 * them. Read every two seconds only while `active`, so a hidden pane polls nothing.
 */
export function useDevServers(active = true) {
  const [servers, setServers] = useState<PreviewInfo[]>([]);
  const [stopping, setStopping] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setServers(await window.agentApi.listDevServers());
    } catch {
      /* a convenience list; the next read tries again */
    }
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const id = setInterval(() => void refresh(), 2000);
    return () => clearInterval(id);
  }, [active, refresh]);

  const stop = useCallback(async (name: string) => {
    setStopping(name);
    try {
      setServers(await window.agentApi.stopDevServer(name));
    } finally {
      setStopping(null);
    }
  }, []);

  return { servers, stopping, stop };
}
