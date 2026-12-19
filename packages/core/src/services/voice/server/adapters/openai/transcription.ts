import { DEFAULT_OPENAI_STT_MODEL, FALLBACK_OPENAI_STT_MODEL } from '../../../voiceModels.js';
import type { VoiceSettingsPort } from '../../ports.js';
import { SPEECH_TO_TEXT_TIMEOUT_MS, fetchWithModelFallback, openAiCompatibleCredentials } from '../http.js';

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

/** Where an OpenAI-style transcription is sent. */
export interface TranscriptionEndpoint {
  baseURL: string;
  apiKey?: string;
  /** Tried in order; the next only after a 400 or 404. */
  models: readonly string[];
  /** `error` refuses a redirect, so the audio cannot be sent on to another address. */
  redirect?: RequestRedirect;
}

/** The language code a transcription service takes: "pt-BR" and "pt_BR" are "pt"; "" and "auto" are none. */
export function transcriptionLanguage(language: string | undefined): string | undefined {
  const base = language?.trim().toLowerCase().replace(/_/g, '-').split('-')[0];
  return base && base !== 'auto' ? base : undefined;
}

/**
 * Post `audioBytes` to an OpenAI-style `/audio/transcriptions` endpoint and return the text.
 * The outcome is `{ ok: false, status }` when every model was refused, so each caller words its own error.
 */
export async function postTranscription(
  endpoint: TranscriptionEndpoint,
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  const bytes = new Uint8Array(audioBytes.buffer, audioBytes.byteOffset, audioBytes.byteLength);
  const code = transcriptionLanguage(language);
  const outcome = await fetchWithModelFallback(endpoint.models, (model) => {
    const form = new FormData();
    form.append('file', new Blob([bytes as unknown as BlobPart], { type: mimeType || 'audio/wav' }), `speech.${extensionForMime(mimeType)}`);
    form.append('model', model);
    form.append('response_format', 'json');
    if (code) form.append('language', code);
    return fetch(`${endpoint.baseURL}/audio/transcriptions`, {
      method: 'POST',
      headers: endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {},
      body: form,
      redirect: endpoint.redirect ?? 'follow',
      signal: AbortSignal.timeout(SPEECH_TO_TEXT_TIMEOUT_MS),
    });
  });
  if (!outcome.ok) return outcome;
  const data = (await outcome.response.json()) as { text?: string };
  return { ok: true, text: (data.text ?? '').trim() };
}

/** Transcribe with OpenAI or an OpenAI-compatible server, trying the newer model first. */
export async function transcribeWithOpenAICompatible(
  settings: VoiceSettingsPort,
  provider: 'openai' | 'compatible',
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const { baseURL, apiKey } = openAiCompatibleCredentials(settings, provider);
  if (!apiKey) {
    throw new Error('Add an OpenAI API key in Settings to use cloud dictation.');
  }
  const models =
    provider === 'openai'
      ? [DEFAULT_OPENAI_STT_MODEL, FALLBACK_OPENAI_STT_MODEL]
      : [FALLBACK_OPENAI_STT_MODEL, DEFAULT_OPENAI_STT_MODEL];
  const outcome = await postTranscription({ baseURL, apiKey, models }, audioBytes, mimeType, language);
  if (outcome.ok) return outcome.text;
  if (outcome.status === 401 || outcome.status === 403) {
    throw new Error('Speech transcription was rejected. Check your OpenAI credentials in Settings.');
  }
  throw new Error(`Speech transcription failed (HTTP ${outcome.status || 'network'}).`);
}
