import {
  DEFAULT_GEMINI_STT_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  FALLBACK_OPENAI_STT_MODEL,
  cleanTranscript,
  resolveDictationBackend,
  type ResolvedDictationBackend,
} from '../index.js';
import type { ProviderId } from '../../settings/types.js';
import { getLocalSttStatus, transcribeLocally } from './localSpeech.js';
import type { VoiceServiceDeps, VoiceSettingsPort } from './ports.js';
import {
  backendNotConfiguredMessage,
  fetchWithModelFallback,
  openAiCompatibleCredentials,
  trimBaseURL,
} from './providerHttp.js';

/** Decoded audio cap; the IPC schema bounds the base64 payload before it is decoded. */
export const MAX_AUDIO_BYTES = 18 * 1024 * 1024;
const STT_TIMEOUT_MS = 30_000;

export interface TranscribeAudioRequest {
  audioBase64: string;
  mimeType: string;
  language?: string;
  activeProvider?: ProviderId;
}

export interface TranscribeAudioResult {
  text: string;
  backend: Exclude<ResolvedDictationBackend, 'none'>;
}

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

async function transcribeWithOpenAICompatible(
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
      signal: AbortSignal.timeout(STT_TIMEOUT_MS),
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

async function transcribeWithGemini(
  settings: VoiceSettingsPort,
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const creds = settings.credentials('google');
  if (!creds.apiKey) {
    throw new Error('Add a Google Gemini API key in Settings to use Gemini dictation.');
  }
  const baseURL = trimBaseURL(creds);
  const savedModel = settings.savedModel('google');
  const model =
    savedModel && /gemini/i.test(savedModel) ? savedModel.replace(/^models\//, '') : DEFAULT_GEMINI_STT_MODEL;

  const langHint = language?.trim() && language !== 'auto' ? ` Language hint: ${language.trim()}.` : '';
  const url = `${baseURL}/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': creds.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Transcribe this spoken audio verbatim. Return ONLY the exact spoken words with natural punctuation—no quotes, no timestamps, no explanations. If the audio is silent or unintelligible noise, return an empty string.${langHint}`,
            },
            {
              inline_data: {
                mime_type: mimeType || 'audio/wav',
                data: audioBytes.toString('base64'),
              },
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
    signal: AbortSignal.timeout(STT_TIMEOUT_MS),
  });

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error('Gemini transcription rejected the API key. Check Google Gemini settings.');
    }
    throw new Error(`Gemini transcription failed (HTTP ${res.status}).`);
  }

  const body = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text =
    body.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? '')
      .join(' ')
      .trim() ?? '';
  return text.replace(/^["']|["']$/g, '').trim();
}

function describeDictationPreference(preference: string): string {
  switch (preference) {
    case 'local':
      return 'Offline';
    case 'openai':
      return 'OpenAI';
    case 'gemini':
      return 'Google Gemini';
    case 'compatible':
      return 'OpenAI-compatible';
    default:
      return preference;
  }
}

/**
 * Transcribe a recorded microphone clip on the trusted host using configured provider credentials.
 * Credentials and preferences come from the host through `settings`; keys never leave the host.
 */
export async function transcribeAudio(
  { settings, offline }: VoiceServiceDeps,
  request: TranscribeAudioRequest
): Promise<TranscribeAudioResult> {
  if (!request.audioBase64 || typeof request.audioBase64 !== 'string') {
    throw new Error('Missing audio payload.');
  }
  const audioBytes = Buffer.from(request.audioBase64, 'base64');
  if (audioBytes.byteLength === 0) {
    return { text: '', backend: 'browser' };
  }
  if (audioBytes.byteLength > MAX_AUDIO_BYTES) {
    throw new Error('Audio clip is too large to transcribe in one chunk.');
  }

  const prefs = settings.preferences();
  const configured = settings.configuredProviders();
  const activeProvider: ProviderId = request.activeProvider ?? settings.defaultProvider() ?? 'openai';

  const localStatus = getLocalSttStatus(prefs.voiceOfflineSttModel);
  const backend = resolveDictationBackend({
    activeProvider,
    configuredProviders: configured,
    preference: prefs.voiceDictationBackend,
    localSttAvailable: localStatus.available,
  });

  if (backend === 'none') {
    throw new Error(backendNotConfiguredMessage('dictation', describeDictationPreference(prefs.voiceDictationBackend)));
  }

  const language = request.language || prefs.voiceDictationLanguage || undefined;

  // Every backend's text goes through cleanTranscript: Whisper-family engines emit markers such as
  // [BLANK_AUDIO] for silence, which would otherwise be typed or sent to the agent as speech.
  if (backend === 'local') {
    const text = await transcribeLocally(offline, audioBytes, language, prefs.voiceOfflineSttModel);
    return { text: cleanTranscript(text), backend: 'local' };
  }

  if (backend === 'openai' || backend === 'compatible') {
    const text = await transcribeWithOpenAICompatible(settings, backend, audioBytes, request.mimeType, language);
    return { text: cleanTranscript(text), backend };
  }

  if (backend === 'gemini') {
    const text = await transcribeWithGemini(settings, audioBytes, request.mimeType, language);
    return { text: cleanTranscript(text), backend };
  }

  throw new Error(
    `No speech-to-text backend is ready. Connect OpenAI or Google Gemini in Settings, or set up local offline STT (${localStatus.detail}).`
  );
}
