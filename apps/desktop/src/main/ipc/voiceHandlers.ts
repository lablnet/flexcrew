import type { IpcHandle } from './ipcTypes.js';
import { shell, type WebContents } from 'electron';
import { buildVoiceSystemPrompt } from '@flexcrew/core/prompts/voice/index.js';
import {
  isCallSupportedForMode,
  parseVoiceModelId,
  loopbackSpeechUrl,
  privateDictationBackend,
  resolveDictationBackend,
  resolveTtsBackend,
  resolveVoiceCallEngine,
  type VoiceCapabilitiesSummary,
} from '@flexcrew/core/services/voice/index.js';
import { desktopSettings } from '../settings/settingsService.js';
import { appendExternalTurn, getCurrentState, getIntegrationRuntime, sendMessage } from '../agentHost.js';
import { showOpenDialog, parentFromEvent } from '../dialogUtils.js';
import {
  getMediaPermissionStatus,
  listScreenShareSources,
  requestMediaPermission,
  selectPendingScreenSource,
} from '../voice/voicePermissions.js';
import {
  GeminiLiveBridge,
  createCallSummaryService,
  createOpenAIRealtimeSession,
  getLocalSttStatus,
  getLocalTtsStatus,
  synthesizeSpeech,
  transcribeAudio,
} from '@flexcrew/core/services/voice/server/index.js';
import { voiceOnnxManager } from '../voice/voiceOnnxManager.js';
import { recordVoiceTranscript, runVoiceAgentTask } from '../voice/voiceToolBridge.js';
import { desktopVoiceDeps, desktopVoiceSettings, getConfiguredProviders, voiceContext } from '../voice/voiceHost.js';
import { voicePresenceBus } from '../voice/presenceBus.js';
import { crewWindowManager } from '../crew/crewWindow.js';
import { AVATAR_PICKER_EXTENSIONS, importCustomAvatar } from '../crew/crewAvatar.js';
import { trustScopeOf } from '../ipcSecurity.js';
import { focusPrimaryWindow, getPrimaryWindow, sendToPrimaryWindow } from '../windowRegistry.js';
import { validateExistingAttachments } from '../attachmentValidation.js';
import {
  parseAgentTask,
  parseAgentTaskOptions,
  parseCallSummaryInput,
  parseCapabilitiesOverride,
  parseCascadeTurn,
  parseCrewAction,
  parseLiveAudio,
  parseLiveFrame,
  parseLiveText,
  parseOfflineModelId,
  parseQuickPrompt,
  parseRealtimeStartOptions,
  parseScreenSourceId,
  parseSynthesizeInput,
  parseToolResponse,
  parseTranscribeInput,
  parseTranscript,
} from './voiceSchemas.js';



/**
 * Gemini Live bridges, one per requesting renderer. A bridge lives only as long as the page that
 * started it: it is stopped when that WebContents is destroyed, crashes, or navigates/reloads, so
 * a socket (and the user's microphone stream) can never outlive its call UI.
 */
const geminiBridges = new Map<number, GeminiLiveBridge>();

function bridgeFor(sender: WebContents): GeminiLiveBridge {
  const existing = geminiBridges.get(sender.id);
  if (existing) return existing;
  const bridge = new GeminiLiveBridge((event) => {
    if (!sender.isDestroyed()) sender.send('voice:gemini-live-event', event);
  }, desktopVoiceSettings);
  geminiBridges.set(sender.id, bridge);
  const release = () => {
    bridge.stop();
    if (geminiBridges.get(sender.id) === bridge) geminiBridges.delete(sender.id);
    sender.removeListener('render-process-gone', release);
    sender.removeListener('did-navigate', release);
  };
  sender.once('destroyed', release);
  sender.on('render-process-gone', release);
  sender.on('did-navigate', release);
  return bridge;
}

/** "Call summary when you hang up", writing through the same external-turn path as voice captions. */
const callSummaries = createCallSummaryService({
  isEnabled: () => desktopSettings.store.read().preferences.voiceCallSummary !== false,
  activeAgent: () => getIntegrationRuntime()?.agent,
  appendExternalTurn,
});

function activeProvider() {
  const state = getCurrentState();
  return state?.model ? parseVoiceModelId(state.model).provider ?? undefined : undefined;
}

export function disposeVoiceRuntimes(): void {
  for (const bridge of geminiBridges.values()) bridge.stop();
  geminiBridges.clear();
  voiceOnnxManager.dispose();
  crewWindowManager.dispose();
}

/** What the Crew may do beyond voice: only stop Flex Pilot (stopping is always safe). */
export interface CrewHostActions {
  stopFlexPilot(): Promise<unknown>;
  /** Open the Flex Pilot bar (its question waits there). */
  showFlexPilot(): Promise<unknown>;
}

export function registerVoiceAndCrewHandlers(handle: IpcHandle, actions: CrewHostActions): void {
  // ---- Permissions & screen-share source enumeration ----
  handle('voice:permissions', () => getMediaPermissionStatus());

  handle('voice:request-permission', (_e, kind: unknown) => {
    if (kind !== 'microphone' && kind !== 'camera' && kind !== 'screen') {
      throw new Error('Invalid media permission kind.');
    }
    return requestMediaPermission(kind);
  });

  handle('voice:screen-sources', () => listScreenShareSources());

  handle('voice:select-screen-source', (_e, sourceId: unknown) => {
    selectPendingScreenSource(parseScreenSourceId(sourceId));
    return true;
  });

  // ---- Capabilities & transparent call engine resolution ----
  handle('voice:capabilities', (_e, rawOverride: unknown): VoiceCapabilitiesSummary => {
    const override = parseCapabilitiesOverride(rawOverride);
    const state = getCurrentState();
    const prefs = desktopSettings.store.read().preferences;
    const activeModel = state?.model || desktopSettings.defaultModel() || 'openai:gpt-4o';
    const activeMode = state?.agentMode ?? 'cowork';
    const configured = getConfiguredProviders();
    const { provider } = parseVoiceModelId(activeModel);
    const discoveredRealtimeModels = prefs.privateMode ? {} : desktopSettings.cachedRealtimeVoiceModels();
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
      sessionOverride: prefs.privateMode ? { engine: 'cascade' } : override,
    });

    const configuredRealtimeProviders: Array<'openai' | 'google'> = [];
    if (configured.has('openai')) configuredRealtimeProviders.push('openai');
    if (configured.has('google')) configuredRealtimeProviders.push('google');

    return {
      activeModel,
      activeMode,
      callSupportedInMode: isCallSupportedForMode(activeMode),
      dictationBackend: prefs.privateMode
        ? privateDictationBackend({
          preference: prefs.voiceDictationBackend,
          whisperServerReady: loopbackSpeechUrl(prefs.voiceWhisperServerUrl) !== null,
          offlineModelInstalled: voiceOnnxManager.isInstalled(prefs.voiceOfflineSttModel),
        })
        : resolveDictationBackend({
          activeProvider: provider ?? undefined,
          configuredProviders: configured,
          preference: prefs.voiceDictationBackend,
          localSttAvailable: localStt.available,
          whisperServerReady: loopbackSpeechUrl(prefs.voiceWhisperServerUrl) !== null,
          groqKeyReady: desktopSettings.snapshot().hasGroqSpeechKey,
        }),
      ttsBackend: prefs.privateMode ? (voiceOnnxManager.isKokoroInstalled() ? 'local' : 'none') : resolveTtsBackend({
        activeProvider: provider ?? undefined,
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
  });

  // ---- Offline ONNX voice models (Whisper STT & Kokoro TTS) ----
  handle('voice:offline-models', () => voiceOnnxManager.snapshot());
  handle('voice:download-offline-model', (_e, modelId: unknown) => voiceOnnxManager.downloadModel(parseOfflineModelId(modelId)));
  handle('voice:cancel-offline-download', (_e, modelId: unknown) => voiceOnnxManager.cancelDownload(parseOfflineModelId(modelId)));
  handle('voice:delete-offline-model', (_e, modelId: unknown) => voiceOnnxManager.deleteModel(parseOfflineModelId(modelId)));
  handle('voice:open-offline-models-dir', () => voiceOnnxManager.openModelsFolder());

  handle('voice:open-model-source', (_e, url: unknown) => {
    if (typeof url !== 'string' || url.length > 512) {
      throw new Error('Only trusted official Hugging Face model pages can be opened.');
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new Error('Only trusted official Hugging Face model pages can be opened.');
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'huggingface.co' || !parsed.pathname.startsWith('/onnx-community/')) {
      throw new Error('Only trusted official Hugging Face model pages can be opened.');
    }
    return shell.openExternal(parsed.toString());
  });

  // ---- Dictation STT & Cascade TTS ----
  handle('voice:transcribe', (_e, request: unknown) =>
    transcribeAudio(desktopVoiceDeps, { ...parseTranscribeInput(request), activeProvider: activeProvider() })
  );

  handle('voice:synthesize', (_e, request: unknown) =>
    synthesizeSpeech(desktopVoiceDeps, { ...parseSynthesizeInput(request), activeProvider: activeProvider() })
  );

  // ---- OpenAI Realtime WebRTC ephemeral token ----
  handle('voice:openai-realtime-session', (_e, rawOptions: unknown) => {
    const options = parseRealtimeStartOptions(rawOptions);
    return createOpenAIRealtimeSession(desktopVoiceSettings, { ...options, ...voiceContext() });
  });

  // ---- Google Gemini Live main-process WebSocket bridge (one per requesting renderer) ----
  handle('voice:gemini-live-start', (event, rawOptions: unknown) => {
    const options = parseRealtimeStartOptions(rawOptions);
    return bridgeFor(event.sender).start({ ...options, ...voiceContext() });
  });

  handle('voice:gemini-live-audio', (event, pcm16kBase64: unknown) => {
    geminiBridges.get(event.sender.id)?.sendAudioChunk(parseLiveAudio(pcm16kBase64));
    return true;
  });

  handle('voice:gemini-live-frame', (event, jpegBase64: unknown) => {
    geminiBridges.get(event.sender.id)?.sendVideoFrame(parseLiveFrame(jpegBase64));
    return true;
  });

  handle('voice:gemini-live-text', (event, text: unknown) => {
    geminiBridges.get(event.sender.id)?.sendText(parseLiveText(text));
    return true;
  });

  handle('voice:gemini-live-tool-response', (event, callId: unknown, name: unknown, output: unknown) => {
    const response = parseToolResponse(callId, name, output);
    geminiBridges.get(event.sender.id)?.sendToolResponse(response.callId, response.name, response.output);
    return true;
  });

  handle('voice:gemini-live-stop', (event) => {
    geminiBridges.get(event.sender.id)?.stop();
    return true;
  });

  // ---- Agent tool bridge, Cascade voice turns & unified transcript persistence ----
  handle('voice:run-agent-task', (_e, task: unknown, options?: unknown) => {
    let parsed: string;
    try {
      parsed = parseAgentTask(task);
    } catch (error) {
      // The realtime model gets a structured error instead of an IPC rejection.
      return JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'Invalid task.' });
    }
    return runVoiceAgentTask(parsed, parseAgentTaskOptions(options));
  });

  handle('voice:send-cascade-turn', async (_e, rawInput: unknown) => {
    const input = parseCascadeTurn(rawInput);
    const state = getCurrentState();
    const attachments = state ? validateExistingAttachments(input.attachments, state.sessionName) : undefined;
    const voiceGuidance = buildVoiceSystemPrompt({
      ...voiceContext(),
      hasScreenShare: input.hasScreenShare,
      hasCamera: input.hasCamera,
      hasAgentToolBridge: false,
    });
    return sendMessage(input.text, undefined, attachments, `## Active Voice Call Instructions\n${voiceGuidance}`);
  });

  handle('voice:save-transcript', (_e, role: unknown, text: unknown, modelLabel: unknown) => {
    const parsed = parseTranscript(role, text, modelLabel);
    return recordVoiceTranscript(parsed.role, parsed.text, parsed.modelLabel);
  });

  handle('voice:summarize-call', (_e, rawInput: unknown) => callSummaries.summarize(parseCallSummaryInput(rawInput)));

  // ---- Presence bus (Main <-> Desktop Crew sync) ----
  handle('voice:get-presence', () => voicePresenceBus.snapshot());

  handle('voice:update-presence', (_e, patch: unknown) => {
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

  handle('crew:set-visible', (event, visible: unknown) => {
    if (typeof visible !== 'boolean') throw new Error('Invalid visibility.');
    // The Crew may only hide itself; showing it is an application-window action.
    if (visible && trustScopeOf(event.sender) === 'application') crewWindowManager.show({ userInitiated: true });
    else if (!visible) crewWindowManager.hide({ userInitiated: true });
    return { visible: crewWindowManager.isVisible };
  });

  handle('crew:set-interactive', (_e, interactive: unknown) => {
    crewWindowManager.setInteractive(interactive === true);
    return true;
  });

  handle('crew:move-by', (_e, dx: unknown, dy: unknown) => {
    if (typeof dx === 'number' && typeof dy === 'number' && Number.isFinite(dx) && Number.isFinite(dy)) {
      // Bound one drag step so a buggy renderer cannot fling the window off every display.
      crewWindowManager.moveBy(Math.max(-500, Math.min(500, dx)), Math.max(-500, Math.min(500, dy)));
    }
    return true;
  });

  handle('crew:snap-position', () => {
    crewWindowManager.snapPosition();
    return true;
  });

  /**
   * Pick a custom avatar: the image is validated (type by magic bytes, ≤ 1.5 MB, no SVG) and copied
   * to `$FLEXCREW_HOME/crew/avatar.<ext>`. The returned managed path is what the renderer saves as
   * `crewCustomAvatarPath`; any other path in that preference is ignored by the presence bus.
   */
  handle('crew:pick-custom-avatar', async (event) => {
    const result = await showOpenDialog(parentFromEvent(event), {
      title: 'Choose custom Crew avatar image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: AVATAR_PICKER_EXTENSIONS }],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return importCustomAvatar(result.filePaths[0]!);
  });

  handle('crew:focus-main', () => {
    focusPrimaryWindow();
    return true;
  });

  handle('crew:quick-prompt', async (_e, text: unknown) => sendMessage(parseQuickPrompt(text)));

  handle('crew:trigger-action', (_e, rawAction: unknown) => {
    const action = parseCrewAction(rawAction);
    // Handled here, not by the app window: Stop must work while the window is closed or busy.
    if (action === 'stop-flex-pilot') {
      void actions.stopFlexPilot().catch(() => {});
      return true;
    }
    if (action === 'open-flex-pilot') {
      void actions.showFlexPilot().catch(() => {});
      return true;
    }
    if (action === 'open-settings' || action === 'start-call' || action === 'toggle-screen') {
      // Recreates the app window if it was closed, so the action has a UI to land in.
      focusPrimaryWindow();
    }
    if (!getPrimaryWindow()) return false;
    sendToPrimaryWindow('crew:action', { action });
    return true;
  });
}
