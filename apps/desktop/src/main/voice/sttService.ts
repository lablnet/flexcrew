import {
  DEFAULT_GEMINI_STT_MODEL,
  DEFAULT_OPENAI_STT_MODEL,
  FALLBACK_OPENAI_STT_MODEL,
  resolveDictationBackend,
  type VoiceDictationBackend,
} from '@flexcrew/core/services/voice/index.js';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { desktopSettings } from '../settings/settingsService.js';
import { getLocalSttStatus, transcribeLocally } from './localSttService.js';

const MAX_AUDIO_BYTES = 18 * 1024 * 1024; // 18 MB hard defensive cap
const STT_TIMEOUT_MS = 30_000;

export interface TranscribeAudioRequest {
  audioBase64: string;
  mimeType: string;
  language?: string;
  activeProvider?: ProviderId;
}

export interface TranscribeAudioResult {
  text: string;
  backend: Exclude<VoiceDictationBackend, 'auto'>;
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

function extensionForMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  return 'webm';
}

async function transcribeWithOpenAICompatible(
  provider: 'openai' | 'compatible',
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const creds = desktopSettings.resolve(provider);
  const apiKey = creds.apiKey || (provider === 'compatible' ? 'dummy' : undefined);
  if (!apiKey) {
    throw new Error('Add an OpenAI API key in Settings to use cloud dictation.');
  }

  const baseURL = creds.baseURL.replace(/\/$/, '');
  const modelsToTry =
    provider === 'openai'
      ? [DEFAULT_OPENAI_STT_MODEL, FALLBACK_OPENAI_STT_MODEL]
      : [FALLBACK_OPENAI_STT_MODEL, DEFAULT_OPENAI_STT_MODEL];

  let lastStatus = 0;
  for (const model of modelsToTry) {
    const form = new FormData();
    const ext = extensionForMime(mimeType);
    const bytes = new Uint8Array(audioBytes.buffer, audioBytes.byteOffset, audioBytes.byteLength);
    form.append('file', new Blob([bytes as unknown as BlobPart], { type: mimeType || 'audio/wav' }), `speech.${ext}`);
    form.append('model', model);
    form.append('response_format', 'json');
    if (language?.trim() && language !== 'auto') {
      form.append('language', language.trim().split('-')[0] ?? language.trim());
    }

    const res = await fetch(`${baseURL}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(STT_TIMEOUT_MS),
    });

    if (res.ok) {
      const data = (await res.json()) as { text?: string };
      return (data.text ?? '').trim();
    }

    lastStatus = res.status;
    // Retry fallback model only on 400/404 model unavailability.
    if (res.status !== 400 && res.status !== 404) {
      break;
    }
  }

  if (lastStatus === 401 || lastStatus === 403) {
    throw new Error('Speech transcription was rejected. Check your OpenAI credentials in Settings.');
  }
  throw new Error(`Speech transcription failed (HTTP ${lastStatus || 'network'}).`);
}

async function transcribeWithGemini(
  audioBytes: Buffer,
  mimeType: string,
  language?: string
): Promise<string> {
  const creds = desktopSettings.resolve('google');
  if (!creds.apiKey) {
    throw new Error('Add a Google Gemini API key in Settings to use Gemini dictation.');
  }
  const baseURL = creds.baseURL.replace(/\/$/, '');
  const savedGoogle = desktopSettings.snapshot().providers.find((p) => p.id === 'google');
  const model =
    savedGoogle?.model && /gemini/i.test(savedGoogle.model)
      ? savedGoogle.model.replace(/^models\//, '')
      : DEFAULT_GEMINI_STT_MODEL;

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

/**
 * Transcribe a recorded microphone clip on the trusted host using configured provider credentials.
 */
export async function transcribeAudio(request: TranscribeAudioRequest): Promise<TranscribeAudioResult> {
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

  const prefs = desktopSettings.snapshot().preferences;
  const configured = getConfiguredProviders();
  const activeProvider: ProviderId =
    request.activeProvider ?? desktopSettings.snapshot().defaultProvider ?? 'openai';

  const localStatus = getLocalSttStatus(prefs.voiceOfflineSttModel);
  const backend = resolveDictationBackend({
    activeProvider,
    configuredProviders: configured,
    preference: prefs.voiceDictationBackend,
    localSttAvailable: localStatus.available,
  });

  const language = request.language || prefs.voiceDictationLanguage || undefined;

  if (backend === 'local') {
    const text = await transcribeLocally(audioBytes, language, prefs.voiceOfflineSttModel);
    return { text, backend: 'local' };
  }

  if (backend === 'openai' || backend === 'compatible') {
    const text = await transcribeWithOpenAICompatible(backend, audioBytes, request.mimeType, language);
    return { text, backend };
  }

  if (backend === 'gemini') {
    const text = await transcribeWithGemini(audioBytes, request.mimeType, language);
    return { text, backend };
  }

  throw new Error(
    `No speech-to-text backend is ready. Connect OpenAI or Google Gemini in Settings, or set up local offline STT (${localStatus.detail}).`
  );
}
