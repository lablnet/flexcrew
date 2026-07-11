import { useCallback, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** Actions of the spending-limit banner. The host applies them to the chat that is open. */
export function useBudgetPause() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'That did not work. Try again.'));
    } finally {
      setBusy(false);
    }
  }, []);

  return {
    busy,
    error,
    resume: useCallback(() => void run(() => window.agentApi.resumeBudget()), [run]),
    raise: useCallback(() => void run(() => window.agentApi.raiseBudgetLimit()), [run]),
  };
}
