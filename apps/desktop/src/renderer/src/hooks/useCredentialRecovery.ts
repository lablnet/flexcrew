import { useCallback, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * "Start fresh" for a saved-keys file that cannot be unlocked: the host moves it aside as a backup
 * so keys can be saved again, and the new snapshot replaces the old one.
 */
export function useCredentialRecovery(onSaved: (snapshot: SettingsSnapshot) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startFresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await window.agentApi.startFreshCredentials());
    } catch (failure) {
      setError(ipcErrorMessage(failure, 'Could not move the saved keys aside.'));
    } finally {
      setBusy(false);
    }
  }, [onSaved]);

  return { busy, error, startFresh };
}
