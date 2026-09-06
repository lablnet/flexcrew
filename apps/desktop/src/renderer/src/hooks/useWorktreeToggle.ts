import { useCallback, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';

/** Turning the Worktree toggle on for the open Code chat. The host decides whether it may. */
export function useWorktreeToggle(chat?: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await window.agentApi.enableWorktree(chat);
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'The worktree could not be created.'));
    } finally {
      setBusy(false);
    }
  }, [chat]);
  return { busy, error, enable, clearError: useCallback(() => setError(null), []) };
}
