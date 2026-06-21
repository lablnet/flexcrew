import { useEffect, useState } from 'react';
import type { DesktopAgentState } from '../../../shared/types/agent.js';

/** Refresh independently of chat turns, with no overlapping polls or updates after disposal. */
export function useVmStatus(initial: DesktopAgentState['vmStatus']) {
  const [status, setStatus] = useState(initial);
  useEffect(() => {
    let disposed = false;
    let pending = false;
    const refresh = async () => {
      if (pending || disposed) return;
      pending = true;
      try {
        const next = await window.agentApi.getVmStatus();
        if (!disposed) setStatus(next);
      } catch {
        if (!disposed) setStatus({ ready: false, message: 'Unable to check the VM provider. Try reopening FlexCrew.' });
      } finally { pending = false; }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    const unsubscribe = window.agentApi.onSettingsChanged(() => void refresh());
    return () => { disposed = true; window.clearInterval(timer); unsubscribe(); };
  }, []);
  const backend = status.backend === 'hypermachine' ? 'OS native' : status.backend === 'lima' ? 'Lima' : status.backend === 'docker' ? 'Docker' : status.backend;
  return { ...status, label: status.ready ? `VM: ${backend ?? 'Connected'}` : 'VM Offline' };
}
