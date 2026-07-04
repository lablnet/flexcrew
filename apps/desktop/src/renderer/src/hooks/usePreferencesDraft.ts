import { useCallback, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

export type Preferences = SettingsSnapshot['preferences'];

interface UsePreferencesDraftOptions {
  snapshot: SettingsSnapshot;
  onSaved: (next: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
  /** Called after a successful save (e.g. to refresh runtime status). */
  afterSave?: () => Promise<void> | void;
  saveErrorFallback: string;
}

/**
 * Editable copy of the saved preferences with explicit save, shared by settings pages that edit
 * preference fields directly (Voice, Desktop Crew). Saving sends the whole draft with the snapshot
 * revision so concurrent edits are rejected by the host instead of overwritten.
 */
export function usePreferencesDraft({ snapshot, onSaved, onDirty, afterSave, saveErrorFallback }: UsePreferencesDraftOptions) {
  const [draft, setDraft] = useState<Preferences>(snapshot.preferences);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  const update = useCallback(
    <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
      setDraft((prev) => ({ ...prev, [key]: value }));
      onDirty(true);
      setChanged(true);
      setSaved(false);
    },
    [onDirty]
  );

  const save = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const result = await window.agentApi.savePreferences({ ...draft, revision: snapshot.revision });
      setDraft(result.preferences);
      onSaved(result);
      onDirty(false);
      setChanged(false);
      setSaved(true);
      await afterSave?.();
    } catch (e: unknown) {
      setError(ipcErrorMessage(e, saveErrorFallback));
    } finally {
      setBusy(false);
    }
  }, [draft, onDirty, onSaved, afterSave, saveErrorFallback, snapshot.revision]);

  return { draft, busy, changed, saved, error, setError, update, save };
}
