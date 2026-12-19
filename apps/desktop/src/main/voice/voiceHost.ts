import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { VoiceServiceDeps, VoiceSettingsPort } from '@flexcrew/core/services/voice/server/index.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getCurrentState } from '../agentHost.js';
import { voiceOnnxManager } from './voiceOnnxManager.js';

/**
 * Desktop adapters for the host-side voice services in `@flexcrew/core/services/voice/server`.
 * This is the only place the voice services meet Electron's settings store, the agent host and the
 * ONNX utility process; the services themselves stay host-agnostic.
 */

/** Providers usable for voice right now: those with a key, plus key-less local/compatible endpoints. */
export function getConfiguredProviders(): Set<ProviderId> {
  const configured = new Set<ProviderId>();
  for (const p of desktopSettings.snapshot().providers) {
    if (p.hasKey || p.id === 'ollama' || p.id === 'compatible') configured.add(p.id);
  }
  return configured;
}

/** Desktop settings seen through the voice settings port; every call reads the current values. */
export const desktopVoiceSettings: VoiceSettingsPort = {
  credentials: (provider) => desktopSettings.resolve(provider),
  preferences: () => desktopSettings.snapshot().preferences,
  defaultProvider: () => desktopSettings.snapshot().defaultProvider,
  configuredProviders: getConfiguredProviders,
  savedModel: (provider) => desktopSettings.snapshot().providers.find((p) => p.id === provider)?.model,
  speechServiceKey: (service) => (service === 'groq' ? desktopSettings.groqSpeechKey() : undefined),
};

/** Settings plus the ONNX utility process, as handed to every voice service. */
export const desktopVoiceDeps: VoiceServiceDeps = {
  settings: desktopVoiceSettings,
  offline: voiceOnnxManager,
};

/** Mode and workspace name of the active conversation, as used by voice prompts. */
export function voiceContext(): { mode: AgentMode; workspaceName?: string } {
  const state = getCurrentState();
  return {
    mode: state?.agentMode ?? 'chat',
    workspaceName: state?.projectRoot?.split(/[/\\]/).pop() || undefined,
  };
}
