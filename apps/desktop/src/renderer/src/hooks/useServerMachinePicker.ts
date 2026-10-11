import { useCallback, useEffect, useState } from 'react';
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { subscribeRemoteMachinesChanged } from '../lib/remoteMachinesEvents.js';

/**
 * The machine picker of a Server chat that has no machine yet: the saved machines, starting the chat
 * on one (the host finds the home folder there first), and adding a machine in the Remote machines dialog.
 */
export function useServerMachinePicker(startServerChat: (machineId: string) => Promise<void>) {
  const [machines, setMachines] = useState<RemoteConnection[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    void window.agentApi.listRemoteMachines().then(setMachines, failure => {
      setMachines([]);
      setError(ipcErrorMessage(failure, 'The machines could not be loaded.'));
    });
  }, []);

  useEffect(() => {
    load();
    return subscribeRemoteMachinesChanged(load);
  }, [load]);

  const start = useCallback(async (id: string) => {
    setBusy(id);
    setError(null);
    try {
      await startServerChat(id);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The chat could not be started on that machine.'));
    } finally {
      setBusy(null);
    }
  }, [startServerChat]);

  const addMachine = useCallback(() => dispatchAppCommand({ type: 'open-remote' }), []);

  return { machines, busy, error, start, addMachine };
}
