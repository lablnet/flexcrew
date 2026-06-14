import { useEffect } from 'react';
import type { IntegrationSnapshot } from '../../../shared/types/settings.js';

/** Poll only while Settings is mounted; never overlap reads or publish after a mutation/unmount. */
export function useIntegrationRefresh(busy: boolean, update: (snapshot: IntegrationSnapshot) => void) {
  useEffect(() => {
    if (busy) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const snapshot = await window.agentApi.getIntegrations();
        if (!cancelled) update(snapshot);
      } catch {
        // Explicit load/save actions report errors; transient status reads retry quietly.
      } finally {
        if (!cancelled) timer = setTimeout(() => void refresh(), 1000);
      }
    };
    timer = setTimeout(() => void refresh(), 1000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [busy, update]);
}
