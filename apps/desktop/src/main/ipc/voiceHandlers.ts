import { BrowserWindow, shell, type IpcMainInvokeEvent } from 'electron';
import {
  buildVoiceSystemPrompt,
  isCallSupportedForMode,
  parseVoiceModelId,
  resolveDictationBackend,
  resolveTtsBackend,
  resolveVoiceCallEngine,
  type OfflineVoiceModelId,
  type VoiceCapabilitiesSummary,
} from '@flexcrew/core/services/voice/index.js';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getCurrentState, sendMessage } from '../agentHost.js';
import { showOpenDialog, parentFromEvent } from '../dialogUtils.js';
import {
  getMediaPermissionStatus,
  listScreenShareSources,
  requestMediaPermission,
  selectPendingScreenSource,
} from '../voice/voicePermissions.js';
import { transcribeAudio, type TranscribeAudioRequest } from '../voice/sttService.js';
import { getLocalSttStatus, getLocalTtsStatus } from '../voice/localSttService.js';
import { voiceOnnxManager } from '../voice/voiceOnnxManager.js';
import { synthesizeSpeech, type SynthesizeSpeechRequest } from '../voice/ttsService.js';
import { createOpenAIRealtimeSession } from '../voice/openaiRealtimeBridge.js';
import { GeminiLiveBridge, type GeminiLiveEvent } from '../voice/geminiLiveBridge.js';
import { recordVoiceTranscript, runVoiceAgentTask } from '../voice/voiceToolBridge.js';
import { voicePresenceBus } from '../voice/presenceBus.js';
import { crewWindowManager } from '../crews/crewWindow.js';

type HandleFn = (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void;

function getMainWindow(): BrowserWindow | null {
  const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.getTitle() !== 'FlexCrew Crew Companion');
  return wins[0] ?? null;
}

function sendToMain(channel: string, payload: unknown): void {
  const win = getMainWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function getConfiguredProviders(): Set<ProviderId> {
  const snap = desktopSettings.snapshot();
  const configured = new Set<ProviderId>();
  for (const p of snap.providers) {
    if (p.hasKey || p.id === 'ollama' || p.id === 'compatible') {
      configured.add(p.id);
    }
  }
  return configured;
}

let geminiBridge: GeminiLiveBridge | null = null;

function ensureGeminiBridge(): GeminiLiveBridge {
  if (!geminiBridge) {
    geminiBridge = new GeminiLiveBridge((event: GeminiLiveEvent) => {
      sendToMain('voice:gemini-live-event', event);
    });
  }
  return geminiBridge;
}

export function disposeVoiceRuntimes(): void {
  geminiBridge?.stop();
  geminiBridge = null;
  voiceOnnxManager.dispose();
  crewWindowManager.dispose();
}

export function registerVoiceAndCrewHandlers(handle: HandleFn): void {
  // ---- Permissions & screen-share source enumeration ----
  handle('voice:permissions', () => getMediaPermissionStatus());

  handle('voice:request-permission', (_e, kind: 'microphone' | 'camera' | 'screen') => {
    if (kind !== 'microphone' && kind !== 'camera' && kind !== 'screen') {
      throw new Error('Invalid media permission kind.');
    }
    return requestMediaPermission(kind);
  });

  handle('voice:screen-sources', () => listScreenShareSources());

  handle('voice:select-screen-source', (_e, sourceId: string) => {
    if (typeof sourceId !== 'string') throw new Error('Invalid screen source ID.');
    selectPendingScreenSource(sourceId);
    return true;
  });

  // ---- Capabilities & transparent call engine resolution ----
  handle(
    'voice:capabilities',
    (
      _e,
      override?: { engine: 'cascade' } | { engine: 'native-realtime'; provider: 'openai' | 'google' }
    ): VoiceCapabilitiesSummary => {
      const state = getCurrentState();
      const snap = desktopSettings.snapshot();
      const prefs = snap.preferences;
      const activeModel = state?.model || desktopSettings.defaultModel() || 'openai:gpt-4o';
      const activeMode = state?.agentMode ?? 'cowork';
      const configured = getConfiguredProviders();
      const { provider: activeProvider } = parseVoiceModelId(activeModel);
      const discoveredRealtimeModels = desktopSettings.cachedRealtimeVoiceModels();
      const localStt = getLocalSttStatus(prefs.voiceOfflineSttModel);
      const localTts = getLocalTtsStatus();

      const resolution = resolveVoiceCallEngine({
        activeModel,
        configuredProviders: configured,
        preferences: {
          voiceCallEngine: prefs.voiceCallEngine,
          voicePinnedProvider: prefs.voicePinnedProvider,
          voiceRealtimeModel: prefs.voiceRealtimeModel,
        },
        discoveredRealtimeModels,
        sessionOverride: override,
      });

      const configuredRealtimeProviders: Array<'openai' | 'google'> = [];
      if (configured.has('openai')) configuredRealtimeProviders.push('openai');
      if (configured.has('google')) configuredRealtimeProviders.push('google');

      return {
        activeModel,
        activeMode,
        callSupportedInMode: isCallSupportedForMode(activeMode),
        dictationBackend: resolveDictationBackend({
          activeProvider,
          configuredProviders: configured,
          preference: prefs.voiceDictationBackend,
          localSttAvailable: localStt.available,
        }),
        ttsBackend: resolveTtsBackend({
          activeProvider,
          configuredProviders: configured,
          preference: prefs.voiceTtsBackend,
          localTtsAvailable: localTts.available,
        }),
        defaultCallResolution: resolution,
        configuredRealtimeProviders,
        discoveredRealtimeModels,
        localStt,
        localTts,
      };
    }
  );

  // ---- Offline ONNX voice models (Whisper STT & Kokoro TTS in isolated utilityProcess) ----
  handle('voice:offline-models', () => voiceOnnxManager.snapshot());

  handle('voice:download-offline-model', (_e, modelId: OfflineVoiceModelId) => {
    return voiceOnnxManager.downloadModel(modelId);
  });

  handle('voice:cancel-offline-download', (_e, modelId: OfflineVoiceModelId) => {
    return voiceOnnxManager.cancelDownload(modelId);
  });

  handle('voice:delete-offline-model', (_e, modelId: OfflineVoiceModelId) => {
    return voiceOnnxManager.deleteModel(modelId);
  });

  handle('voice:open-offline-models-dir', () => voiceOnnxManager.openModelsFolder());

  handle('voice:open-model-source', (_e, url: string) => {
    if (typeof url !== 'string' || !url.startsWith('https://huggingface.co/onnx-community/')) {
      throw new Error('Only trusted official Hugging Face model pages can be opened.');
    }
    return shell.openExternal(url);
  });

  // ---- Dictation STT & Cascade TTS ----
  handle('voice:transcribe', (_e, request: TranscribeAudioRequest) => {
    const state = getCurrentState();
    const activeProvider = state?.model ? parseVoiceModelId(state.model).provider : undefined;
    return transcribeAudio({ ...request, activeProvider });
  });

  handle('voice:synthesize', (_e, request: SynthesizeSpeechRequest) => {
    const state = getCurrentState();
    const activeProvider = state?.model ? parseVoiceModelId(state.model).provider : undefined;
    return synthesizeSpeech({ ...request, activeProvider });
  });

  // ---- OpenAI Realtime WebRTC ephemeral token ----
  handle(
    'voice:openai-realtime-session',
    (_e, options: { model?: string; voice?: string; hasScreenShare?: boolean; hasCamera?: boolean }) => {
      const state = getCurrentState();
      return createOpenAIRealtimeSession({
        model: options?.model,
        voice: options?.voice,
        mode: state?.agentMode ?? 'chat',
        workspaceName: state?.projectRoot?.split(/[/\\]/).pop(),
        hasScreenShare: !!options?.hasScreenShare,
        hasCamera: !!options?.hasCamera,
      });
    }
  );

  // ---- Google Gemini Live main-process WebSocket bridge ----
  handle(
    'voice:gemini-live-start',
    (_e, options: { model?: string; voice?: string; hasScreenShare?: boolean; hasCamera?: boolean }) => {
      const state = getCurrentState();
      return ensureGeminiBridge().start({
        model: options?.model,
        voice: options?.voice,
        mode: state?.agentMode ?? 'chat',
        workspaceName: state?.projectRoot?.split(/[/\\]/).pop(),
        hasScreenShare: !!options?.hasScreenShare,
        hasCamera: !!options?.hasCamera,
      });
    }
  );

  handle('voice:gemini-live-audio', (_e, pcm16kBase64: string) => {
    geminiBridge?.sendAudioChunk(pcm16kBase64);
    return true;
  });

  handle('voice:gemini-live-frame', (_e, jpegBase64: string) => {
    geminiBridge?.sendVideoFrame(jpegBase64);
    return true;
  });

  handle('voice:gemini-live-text', (_e, text: string) => {
    geminiBridge?.sendText(text);
    return true;
  });

  handle('voice:gemini-live-tool-response', (_e, callId: string, name: string, output: string) => {
    geminiBridge?.sendToolResponse(callId, name, output);
    return true;
  });

  handle('voice:gemini-live-stop', () => {
    geminiBridge?.stop();
    return true;
  });

  // ---- Agent tool bridge, Cascade voice turns & unified transcript persistence ----
  handle('voice:run-agent-task', (_e, task: string) => runVoiceAgentTask(task));

  handle(
    'voice:send-cascade-turn',
    async (
      _e,
      input: {
        text: string;
        attachments?: MessageAttachment[];
        hasScreenShare?: boolean;
        hasCamera?: boolean;
      }
    ) => {
      const state = getCurrentState();
      const voiceGuidance = buildVoiceSystemPrompt({
        mode: state?.agentMode ?? 'chat',
        workspaceName: state?.projectRoot?.split(/[/\\]/).pop(),
        hasScreenShare: !!input?.hasScreenShare,
        hasCamera: !!input?.hasCamera,
        hasAgentToolBridge: false,
      });
      return sendMessage(
        input?.text ?? '',
        undefined,
        input?.attachments,
        `## Active Voice Call Instructions\n${voiceGuidance}`
      );
    }
  );

  handle('voice:save-transcript', (_e, role: 'user' | 'assistant', text: string, modelLabel?: string) => {
    if (role !== 'user' && role !== 'assistant') throw new Error('Invalid transcript role.');
    return recordVoiceTranscript(role, text, modelLabel);
  });

  // ---- Presence bus (Main <-> Desktop Crew sync) ----
  handle('voice:get-presence', () => voicePresenceBus.snapshot());

  handle('voice:update-presence', (_e, patch: Record<string, unknown>) => {
    voicePresenceBus.updateVoice(patch);
    return voicePresenceBus.snapshot();
  });

  // ---- Desktop Crews floating companion controls ----
  handle('crew:get-state', () => ({
    visible: crewWindowManager.isVisible,
    presence: voicePresenceBus.snapshot(),
  }));

  handle('crew:toggle', () => ({
    visible: crewWindowManager.toggle(),
  }));

  handle('crew:set-visible', (_e, visible: boolean) => {
    if (visible) crewWindowManager.show();
    else crewWindowManager.hide();
    return { visible: crewWindowManager.isVisible };
  });

  handle('crew:set-interactive', (_e, interactive: boolean) => {
    crewWindowManager.setInteractive(!!interactive);
    return true;
  });

  handle('crew:move-by', (_e, dx: number, dy: number) => {
    if (typeof dx === 'number' && typeof dy === 'number' && Number.isFinite(dx) && Number.isFinite(dy)) {
      crewWindowManager.moveBy(dx, dy);
    }
    return true;
  });

  handle('crew:snap-position', () => {
    crewWindowManager.snapPosition();
    return true;
  });

  handle('crew:pick-custom-avatar', async (event) => {
    const result = await showOpenDialog(parentFromEvent(event), {
      title: 'Choose custom Crew avatar image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'] }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0]!;
  });

  handle('crew:focus-main', () => {
    const main = getMainWindow();
    if (main) {
      if (main.isMinimized()) main.restore();
      main.show();
      main.focus();
    }
    return true;
  });

  handle('crew:quick-prompt', async (_e, text: string) => {
    const clean = typeof text === 'string' ? text.trim() : '';
    if (!clean) return false;
    return sendMessage(clean);
  });

  handle(
    'crew:trigger-action',
    (_e, action: 'start-call' | 'toggle-mute' | 'toggle-screen' | 'end-call' | 'open-settings') => {
      const main = getMainWindow();
      if (action === 'open-settings' || action === 'start-call' || action === 'toggle-screen') {
        if (main) {
          if (main.isMinimized()) main.restore();
          main.show();
          main.focus();
        }
      }
      sendToMain('crew:action', { action });
      return true;
    }
  );
}
