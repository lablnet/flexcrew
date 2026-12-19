import { useCallback, useEffect, useState } from 'react';
import { EMPTY_PILOT_MEMORY, memoryIsEmpty, type PilotMemory, type PilotMemoryKind } from '@flexcrew/core/services/flexPilot/memory/pilotMemory.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * What Flex Pilot remembers of the user's recent tasks, for Settings. The host keeps and checks
 * it; this only shows it and asks the host to forget an entry or everything.
 */
export function useFlexPilotMemory() {
  const [memory, setMemory] = useState<PilotMemory>(EMPTY_PILOT_MEMORY);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void window.agentApi.flexPilotMemory().then(setMemory).catch(() => undefined);
  }, []);

  const forget = useCallback(async (kind: PilotMemoryKind, index: number) => {
    try {
      const result = await window.agentApi.flexPilotForgetMemory(kind, index);
      if (result.ok) setMemory(result.memory);
      setMessage(result.ok ? 'Forgotten.' : result.reason);
    } catch (e) {
      setMessage(ipcErrorMessage(e, 'Flex Pilot could not forget that.'));
    }
  }, []);

  const clear = useCallback(async () => {
    try {
      const result = await window.agentApi.flexPilotClearMemory();
      setMemory(result.memory);
      setMessage(result.summary);
    } catch (e) {
      setMessage(ipcErrorMessage(e, 'The memory could not be cleared.'));
    }
  }, []);

  return { preferences: memory.preferences, tasks: memory.tasks, canClear: !memoryIsEmpty(memory), forget, clear, message };
}
