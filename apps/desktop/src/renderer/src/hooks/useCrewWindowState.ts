import { useCallback, useEffect, useState } from 'react';
import type { CrewCharacterId } from '@flexcrew/core/services/voice/index.js';

/** Tracks floating Desktop Crew visibility & custom avatar preview for the main window. */
export function useCrewWindowState(settingsRevision?: number) {
  const [visible, setVisible] = useState(false);
  const [character, setCharacter] = useState<CrewCharacterId>('spark');
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!window.agentApi?.getCrewState) return;
    void window.agentApi.getCrewState().then((res) => {
      setVisible(res.visible);
      setCharacter(res.presence.crewCharacterId);
      setCustomAvatarDataUrl(res.presence.crewCustomAvatarDataUrl);
    });
    return window.agentApi.onVoicePresenceUpdate?.((snap) => {
      setCharacter(snap.crewCharacterId);
      setCustomAvatarDataUrl(snap.crewCustomAvatarDataUrl);
    });
  }, [settingsRevision]);

  const toggle = useCallback(() => {
    void window.agentApi.toggleCrewWindow?.().then((res) => setVisible(res.visible));
  }, []);

  return { visible, character, customAvatarDataUrl, toggle };
}
