import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getCurrentState } from '../agentHost.js';

/**
 * Shared provider/context helpers for the voice services (capabilities, STT, TTS, realtime bridges).
 */

/** Providers usable for voice right now: those with a key, plus key-less local/compatible endpoints. */
export function getConfiguredProviders(): Set<ProviderId> {
  const configured = new Set<ProviderId>();
  for (const p of desktopSettings.snapshot().providers) {
    if (p.hasKey || p.id === 'ollama' || p.id === 'compatible') configured.add(p.id);
  }
  return configured;
}

/** Mode and workspace name of the active conversation, as used by voice prompts. */
export function voiceContext(): { mode: AgentMode; workspaceName?: string } {
  const state = getCurrentState();
  return {
    mode: state?.agentMode ?? 'chat',
    workspaceName: state?.projectRoot?.split(/[/\\]/).pop() || undefined,
  };
}

/** Message shown when the user explicitly picked a backend that is not usable (resolution returned `'none'`). */
export function backendNotConfiguredMessage(kind: 'dictation' | 'speech', preference: string): string {
  const label = kind === 'dictation' ? 'speech-to-text' : 'text-to-speech';
  return `${preference} ${label} is selected in Voice settings but not configured. Set it up in Settings → Voice & Crews or choose another backend.`;
}

/**
 * Try OpenAI-compatible audio models in order, retrying the next one only when the server says the
 * model is unavailable (HTTP 400/404). Returns the first OK response, or the last failure status.
 */
export async function fetchWithModelFallback(
  models: readonly string[],
  request: (model: string) => Promise<Response>
): Promise<{ ok: true; response: Response } | { ok: false; status: number }> {
  let lastStatus = 0;
  for (const model of models) {
    const response = await request(model);
    if (response.ok) return { ok: true, response };
    lastStatus = response.status;
    if (response.status !== 400 && response.status !== 404) break;
  }
  return { ok: false, status: lastStatus };
}

/** Credentials for an OpenAI-style audio endpoint; compatible servers may run without a key. */
export function openAiCompatibleCredentials(provider: 'openai' | 'compatible'): { baseURL: string; apiKey?: string } {
  const creds = desktopSettings.resolve(provider);
  return {
    baseURL: creds.baseURL.replace(/\/$/, ''),
    apiKey: creds.apiKey || (provider === 'compatible' ? 'dummy' : undefined),
  };
}
