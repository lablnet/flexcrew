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

  const modelsToTry =
    provider === 'openai'
      ? [DEFAULT_OPENAI_STT_MODEL, FALLBACK_OPENAI_STT_MODEL]
      : [FALLBACK_OPENAI_STT_MODEL, DEFAULT_OPENAI_STT_MODEL];

  const bytes = new Uint8Array(audioBytes.buffer, audioBytes.byteOffset, audioBytes.byteLength);
  const outcome = await fetchWithModelFallback(modelsToTry, (model) => {
    const form = new FormData();
    form.append('file', new Blob([bytes as unknown as BlobPart], { type: mimeType || 'audio/wav' }), `speech.${extensionForMime(mimeType)}`);
    form.append('model', model);
    form.append('response_format', 'json');
    if (language?.trim() && language !== 'auto') {
      form.append('language', language.trim().split('-')[0] ?? language.trim());
    }
    return fetch(`${baseURL}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(SPEECH_TO_TEXT_TIMEOUT_MS),
    });
  });

  if (outcome.ok) {
    const data = (await outcome.response.json()) as { text?: string };
    return (data.text ?? '').trim();
  }

  const lastStatus = outcome.status;
  if (lastStatus === 401 || lastStatus === 403) {
    throw new Error('Speech transcription was rejected. Check your OpenAI credentials in Settings.');
  }
  throw new Error(`Speech transcription failed (HTTP ${lastStatus || 'network'}).`);
}
