import { useCallback, useEffect, useState } from 'react';
import type { CrewCharacterId } from '@flexcrew/core/services/crew/index.js';
import type { VoicePresenceSnapshot } from '@flexcrew/core/services/voice/index.js';

/**
 * Tracks floating Desktop Crew visibility & avatar preview for the main window. Visibility
 * comes from the host-owned `presence.crewVisible`, so hiding the crew from its own window,
 * a tray/OS shortcut or Settings is reflected here too.
 */
export function useCrewWindowState(settingsRevision?: number) {
  const [visible, setVisible] = useState(false);
  const [character, setCharacter] = useState<CrewCharacterId>('spark');
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!window.agentApi?.getCrewState) return;
    let active = true;
    const apply = (snap: VoicePresenceSnapshot) => {
      if (!active) return;
      setVisible(snap.crewVisible);
      setCharacter(snap.crewCharacterId);
      setCustomAvatarDataUrl(snap.crewCustomAvatarDataUrl);
    };
    void window.agentApi
      .getCrewState()
      .then((res) => apply({ ...res.presence, crewVisible: res.presence.crewVisible ?? res.visible }))
      .catch(() => {});
    const unsubscribe = window.agentApi.onVoicePresenceUpdate?.(apply);
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [settingsRevision]);

  const toggle = useCallback(() => {
    void window.agentApi.toggleCrewWindow?.().then((res) => setVisible(res.visible)).catch(() => {});
  }, []);

  return { visible, character, customAvatarDataUrl, toggle };
}
