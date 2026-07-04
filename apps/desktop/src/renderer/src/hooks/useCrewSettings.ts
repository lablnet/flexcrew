import { useCallback, useEffect, useState } from 'react';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type { CrewCharacterId } from '../../../shared/types/voice.js';

interface UseCrewSettingsOptions {
  snapshot: SettingsSnapshot;
  onSaved: (next: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/** Headless state & IPC hook for Settings → Desktop Crew. */
export function useCrewSettings({ snapshot, onSaved, onDirty }: UseCrewSettingsOptions) {
  const [crewVisible, setCrewVisible] = useState(false);
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string | undefined>(undefined);

  const refreshCrew = useCallback(async () => {
    try {
      const state = await window.agentApi.getCrewState();
      setCrewVisible(state.visible);
      setCustomAvatarDataUrl(state.presence.crewCustomAvatarDataUrl);
    } catch {
      /* optional status refresh */
    }
  }, []);

  const prefs = usePreferencesDraft({
    snapshot,
    onSaved,
    onDirty,
    afterSave: refreshCrew,
    saveErrorFallback: 'Could not save Desktop Crew settings.',
  });
  const { update, setError } = prefs;

  useEffect(() => {
    void refreshCrew();
  }, [refreshCrew, snapshot.revision]);

  // Stay in sync when the Crew hides itself (its own button, the shortcut or the tray).
  useEffect(() => {
    if (!window.agentApi?.onVoicePresenceUpdate) return;
    return window.agentApi.onVoicePresenceUpdate((presence) => {
      setCrewVisible(presence.crewVisible);
      setCustomAvatarDataUrl(presence.crewCustomAvatarDataUrl);
    });
  }, []);

  const toggleCrewNow = useCallback(async () => {
    const res = await window.agentApi.toggleCrewWindow();
    setCrewVisible(res.visible);
  }, []);

  const pickCustomAvatar = useCallback(async () => {
    // The host validates the image and returns its managed copy under $FLEXCREW_HOME; it rejects
    // non-images or oversized files, so surface that instead of an unhandled rejection.
    let picked: string | null;
    try {
      setError('');
      picked = await window.agentApi.pickCustomCrewAvatar();
    } catch (err) {
      setError(ipcErrorMessage(err, 'Could not use that image. Pick a PNG, JPEG, GIF or WebP under 1.5 MB.'));
      return;
    }
    if (!picked) return;
    update('crewCustomAvatarPath', picked);
    update('crewCharacterId', 'custom' as CrewCharacterId);
    await refreshCrew();
  }, [update, setError, refreshCrew]);

  return {
    ...prefs,
    crewVisible,
    customAvatarDataUrl,
    toggleCrewNow,
    pickCustomAvatar,
  };
}
