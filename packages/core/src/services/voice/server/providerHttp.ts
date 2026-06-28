import type { VoiceProviderCredentials, VoiceSettingsPort } from './ports.js';

/** Shared HTTP helpers for the host-side voice services (STT, TTS, realtime). */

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

/** Base URL without a trailing slash. */
export function trimBaseURL(credentials: VoiceProviderCredentials): string {
  return credentials.baseURL.replace(/\/$/, '');
}

/** Credentials for an OpenAI-style audio endpoint; compatible servers may run without a key. */
export function openAiCompatibleCredentials(
  settings: VoiceSettingsPort,
  provider: 'openai' | 'compatible'
): { baseURL: string; apiKey?: string } {
  const creds = settings.credentials(provider);
  return {
    baseURL: trimBaseURL(creds),
    apiKey: creds.apiKey || (provider === 'compatible' ? 'dummy' : undefined),
  };
}
