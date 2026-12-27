import { useEffect, useMemo, useState } from 'react';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { DesktopAgentState } from '../../../shared/types/agent.js';
import type { ChatMessage } from '../../../shared/types.js';
import { chatNeededVm, vmBadge, type VmBadge } from '../lib/vmBadge.js';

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

/** Whether this chat already had a command or skill script turned away because the VM is not ready. */
export function useChatNeededVm(messages: readonly ChatMessage[]): boolean {
  return useMemo(() => chatNeededVm(messages), [messages]);
}

/** The chat header's VM badge (`vmBadge`), kept up to date with the VM's status. */
export function useVmBadge(initial: DesktopAgentState['vmStatus'], mode: AgentMode | undefined, neededInChat: boolean): VmBadge | null {
  const vm = useVmStatus(initial);
  return vmBadge(mode, vm, neededInChat);
}
