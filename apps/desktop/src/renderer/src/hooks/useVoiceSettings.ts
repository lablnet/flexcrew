import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  describeVoiceStatus,
  optionDescription,
  voiceAvailability,
  voiceBackendWarnings,
  voiceChoices,
} from '../lib/voice/voiceSettingsView.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import type {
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

interface DeviceOption {
  deviceId: string;
  label: string;
}

/**
 * Headless state & IPC hook for Settings → Voice: permissions, readiness status, devices,
 * offline voice downloads and the voice preview. Desktop Crew lives in `useCrewSettings`.
 */
export function useVoiceSettings({ snapshot, onSaved, onDirty }: UseVoiceSettingsOptions) {
  const [permissions, setPermissions] = useState<MediaPermissionStatus | null>(null);
  const [capabilities, setCapabilities] = useState<VoiceCapabilitiesSummary | null>(null);
  const [offlineModels, setOfflineModels] = useState<OfflineModelsSnapshot | null>(null);
  const [audioInputs, setAudioInputs] = useState<DeviceOption[]>([]);
  const [videoInputs, setVideoInputs] = useState<DeviceOption[]>([]);
  const [testingVoice, setTestingVoice] = useState(false);

  const refreshRuntime = useCallback(async () => {
    try {
      const [perms, caps, offline] = await Promise.all([
        window.agentApi.getVoicePermissions(),
        window.agentApi.getVoiceCapabilities(),
        window.agentApi.getOfflineVoiceModels(),
      ]);
      setPermissions(perms);
      setCapabilities(caps);
      setOfflineModels(offline);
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

  const prefs = usePreferencesDraft({
    snapshot,
    onSaved,
    onDirty,
    afterSave: refreshRuntime,
    saveErrorFallback: 'Could not save voice settings.',
  });
  const { setError } = prefs;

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
        setOfflineModels(await window.agentApi.downloadOfflineVoiceModel(id));
        await refreshRuntime();
      } catch (e: unknown) {
        setError(ipcErrorMessage(e, 'The download didn’t finish. Check your internet connection and try again.'));
      }
    },
    [refreshRuntime, setError]
  );

  const cancelOfflineDownload = useCallback(async (id: OfflineVoiceModelId) => {
    setOfflineModels(await window.agentApi.cancelOfflineVoiceDownload(id));
  }, []);

  const deleteOfflineModel = useCallback(
    async (id: OfflineVoiceModelId) => {
      setError('');
      setOfflineModels(await window.agentApi.deleteOfflineVoiceModel(id));
      await refreshRuntime();
    },
    [refreshRuntime, setError]
  );

  const openOfflineModelsDir = useCallback(() => {
    void window.agentApi.openOfflineVoiceModelsDir();
  }, []);

  const openOfflineModelSource = useCallback((url: string) => {
    void window.agentApi.openOfflineVoiceModelSource(url);
  }, []);

  const requestPermission = useCallback(async (kind: 'microphone' | 'camera' | 'screen') => {
    setPermissions(await window.agentApi.requestVoicePermission(kind));
    // Device names are only visible after the microphone/camera has been allowed.
    await refreshRuntime();
  }, [refreshRuntime]);

  const voicePreset = prefs.draft.voicePreset;
  const testVoicePlayback = useCallback(async () => {
    setTestingVoice(true);
    setError('');
    try {
      const sample = 'Hello! This is how FlexCrew will sound when it talks to you.';
      const result = await window.agentApi.synthesizeSpeech({ text: sample, voice: voicePreset });
      if (result.audioBase64) {
        const audio = new Audio(`data:${result.mimeType || 'audio/mpeg'};base64,${result.audioBase64}`);
        await audio.play();
      } else if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(sample));
      }
    } catch (e: unknown) {
      setError(ipcErrorMessage(e, 'Could not play the voice preview.'));
    } finally {
      setTestingVoice(false);
    }
  }, [voicePreset, setError]);

  const backendWarnings = useMemo(() => voiceBackendWarnings(capabilities), [capabilities]);
  const statusRows = useMemo(() => describeVoiceStatus(capabilities, permissions), [capabilities, permissions]);
  // Which services can actually run, so Settings never offers a choice that silently does nothing.
  const availability = useMemo(() => voiceAvailability(snapshot.providers, capabilities), [snapshot.providers, capabilities]);
  const choices = useMemo(() => voiceChoices(availability), [availability]);
  const liveVoiceAvailable = availability.openai || availability.google;
  const dictationHelp = optionDescription(choices.dictationBackends, prefs.draft.voiceDictationBackend);
  const ttsHelp = optionDescription(choices.ttsBackends, prefs.draft.voiceTtsBackend);

  return {
    ...prefs,
    permissions,
    capabilities,
    backendWarnings,
    statusRows,
    liveVoiceAvailable,
    choices,
    dictationHelp,
    ttsHelp,
    offlineModels,
    audioInputs,
    videoInputs,
    testingVoice,
    requestPermission,
    testVoicePlayback,
    downloadOfflineModel,
    cancelOfflineDownload,
    deleteOfflineModel,
    openOfflineModelsDir,
    openOfflineModelSource,
  };
}
