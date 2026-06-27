import { useCallback, useEffect, useState } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type {
  CrewCharacterId,
  MediaPermissionStatus,
  OfflineModelsSnapshot,
  OfflineVoiceModelId,
  VoiceCapabilitiesSummary,
} from '../../../shared/types/voice.js';

interface UseVoiceSettingsOptions {
  snapshot: SettingsSnapshot;
  onSaved: (next: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/**
 * Headless state & IPC hook for Settings → Voice & Crews.
 */
export function useVoiceSettings({ snapshot, onSaved, onDirty }: UseVoiceSettingsOptions) {
  const [draft, setDraft] = useState(snapshot.preferences);
  const [permissions, setPermissions] = useState<MediaPermissionStatus | null>(null);
  const [capabilities, setCapabilities] = useState<VoiceCapabilitiesSummary | null>(null);
  const [offlineModels, setOfflineModels] = useState<OfflineModelsSnapshot | null>(null);
  const [audioInputs, setAudioInputs] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [videoInputs, setVideoInputs] = useState<Array<{ deviceId: string; label: string }>>([]);
  const [crewVisible, setCrewVisible] = useState(false);
  const [customAvatarDataUrl, setCustomAvatarDataUrl] = useState<string | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [testingVoice, setTestingVoice] = useState(false);

  const refreshRuntime = useCallback(async () => {
    try {
      const [perms, caps, crewState, offline] = await Promise.all([
        window.agentApi.getVoicePermissions(),
        window.agentApi.getVoiceCapabilities(),
        window.agentApi.getCrewState(),
        window.agentApi.getOfflineVoiceModels(),
      ]);
      setPermissions(perms);
      setCapabilities(caps);
      setOfflineModels(offline);
      setCrewVisible(crewState.visible);
      setCustomAvatarDataUrl(crewState.presence.crewCustomAvatarDataUrl);
      if (navigator.mediaDevices?.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        setAudioInputs(
          devices
            .filter((d) => d.kind === 'audioinput' && d.deviceId)
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }))
        );
        setVideoInputs(
          devices
            .filter((d) => d.kind === 'videoinput' && d.deviceId)
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }))
        );
      }
    } catch {
      /* optional diagnostic refresh */
    }
  }, []);

  useEffect(() => {
    void refreshRuntime();
  }, [refreshRuntime, snapshot.revision]);

  useEffect(() => {
    if (!window.agentApi?.onOfflineVoiceModelProgress) return;
    return window.agentApi.onOfflineVoiceModelProgress((next) => {
      setOfflineModels(next);
    });
  }, []);

  const downloadOfflineModel = useCallback(
    async (id: OfflineVoiceModelId) => {
      setError('');
      try {
        const next = await window.agentApi.downloadOfflineVoiceModel(id);
        setOfflineModels(next);
        await refreshRuntime();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : 'Offline model download failed.');
      }
    },
    [refreshRuntime]
  );

  const cancelOfflineDownload = useCallback(async (id: OfflineVoiceModelId) => {
    const next = await window.agentApi.cancelOfflineVoiceDownload(id);
    setOfflineModels(next);
  }, []);

  const deleteOfflineModel = useCallback(
    async (id: OfflineVoiceModelId) => {
      setError('');
      const next = await window.agentApi.deleteOfflineVoiceModel(id);
      setOfflineModels(next);
      await refreshRuntime();
    },
    [refreshRuntime]
  );

  const openOfflineModelsDir = useCallback(() => {
    void window.agentApi.openOfflineVoiceModelsDir();
  }, []);

  const openOfflineModelSource = useCallback((url: string) => {
    void window.agentApi.openOfflineVoiceModelSource(url);
  }, []);

  const update = useCallback(
    <K extends keyof typeof draft>(key: K, value: (typeof draft)[K]) => {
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
      const result = await window.agentApi.savePreferences({
        ...draft,
        revision: snapshot.revision,
      });
      setDraft(result.preferences);
      onSaved(result);
      onDirty(false);
      setChanged(false);
      setSaved(true);
      await refreshRuntime();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not save Voice & Crew preferences.');
    } finally {
      setBusy(false);
    }
  }, [draft, onDirty, onSaved, refreshRuntime, snapshot.revision]);

  const requestPermission = useCallback(async (kind: 'microphone' | 'camera' | 'screen') => {
    const next = await window.agentApi.requestVoicePermission(kind);
    setPermissions(next);
  }, []);

  const toggleCrewNow = useCallback(async () => {
    const res = await window.agentApi.toggleCrewWindow();
    setCrewVisible(res.visible);
  }, []);

  const pickCustomAvatar = useCallback(async () => {
    const picked = await window.agentApi.pickCustomCrewAvatar();
    if (!picked) return;
    update('crewCustomAvatarPath', picked);
    update('crewCharacterId', 'custom' as CrewCharacterId);
  }, [update]);

  const testVoicePlayback = useCallback(async () => {
    setTestingVoice(true);
    setError('');
    try {
      const sample = 'Hello! FlexCrew voice is ready to help with your workspace.';
      const result = await window.agentApi.synthesizeSpeech({
        text: sample,
        voice: draft.voicePreset,
      });
      if (result.audioBase64) {
        const audio = new Audio(`data:${result.mimeType || 'audio/mpeg'};base64,${result.audioBase64}`);
        await audio.play();
      } else if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(sample));
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not play voice preview.');
    } finally {
      setTestingVoice(false);
    }
  }, [draft.voicePreset]);

  return {
    draft,
    permissions,
    capabilities,
    offlineModels,
    audioInputs,
    videoInputs,
    crewVisible,
    customAvatarDataUrl,
    busy,
    changed,
    saved,
    error,
    testingVoice,
    update,
    save,
    requestPermission,
    toggleCrewNow,
    pickCustomAvatar,
    testVoicePlayback,
    downloadOfflineModel,
    cancelOfflineDownload,
    deleteOfflineModel,
    openOfflineModelsDir,
    openOfflineModelSource,
  };
}
