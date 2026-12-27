import { useCallback, useMemo, useState } from 'react';
import { effortMenu, effortPreference } from '../lib/effortMenu.js';
import { setSettingsSnapshot, useSettingsSnapshot } from './useSettingsSnapshot.js';

/**
 * The composer's effort menu for the active model. Like the model picker, the choice is the saved
 * app-wide preference (Settings → Agent & generation → Effort), so every chat and mode follows it.
 */
export function useEffortPicker(model: string) {
  const { snapshot } = useSettingsSnapshot();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const menu = useMemo(() => effortMenu(model, snapshot?.preferences.effort), [model, snapshot?.preferences.effort]);

  const choose = useCallback(async (value: string) => {
    if (!menu || value === menu.value) return;
    setBusy(true);
    setError('');
    try {
      // Read the newest settings first, so a change made elsewhere is never overwritten.
      const latest = await window.agentApi.getSettings();
      setSettingsSnapshot(await window.agentApi.savePreferences({ ...latest.preferences, effort: effortPreference(value), revision: latest.revision }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not change the effort.');
    } finally {
      setBusy(false);
    }
  }, [menu]);

  return { menu, busy, error, choose };
}
