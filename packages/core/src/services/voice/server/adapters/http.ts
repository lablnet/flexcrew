import type { VoiceProviderCredentials, VoiceSettingsPort } from '../ports.js';

/** Shared helpers for the provider adapters (OpenAI, Gemini, macOS speech). */

/** How long one transcription request may take. */
export const SPEECH_TO_TEXT_TIMEOUT_MS = 30_000;
/** How long one speech synthesis request (cloud or `say`) may take. */
export const TEXT_TO_SPEECH_TIMEOUT_MS = 25_000;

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
