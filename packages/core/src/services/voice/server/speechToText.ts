import { cleanTranscript } from '../transcriptFilter.js';
import { privacyConfiguration } from '../../privacy/runtime.js';
import { getInstalledWhisperModel } from './offline/offlineModelStore.js';
import { backendNotConfiguredMessage, privateDictationBackend, resolveDictationBackend } from '../speechBackends.js';
import { loopbackSpeechUrl } from '../loopbackUrl.js';
import { transcribeWithWhisperServer } from './adapters/local/whisperServer.js';
import { transcribeWithGroq } from './adapters/groq/transcription.js';
import type { ProviderId } from '../../settings/types.js';
import type { TranscribeAudioInput, TranscribeAudioOutput } from '../types.js';
import { transcribeWithGemini } from './adapters/gemini/transcription.js';
import { getLocalSttStatus, transcribeLocally } from './adapters/local/localSpeech.js';
import { transcribeWithOpenAICompatible } from './adapters/openai/transcription.js';
import type { VoiceServiceDeps } from './ports.js';

/** Decoded audio cap; the IPC schema bounds the base64 payload before it is decoded. */
export const MAX_AUDIO_BYTES = 18 * 1024 * 1024;

/** A clip to transcribe plus the active chat provider, which the host fills in. */
export interface TranscribeAudioRequest extends TranscribeAudioInput {
  activeProvider?: ProviderId;
}

/**
 * Transcribe a recorded microphone clip on the trusted host using configured provider credentials.
 * Credentials and preferences come from the host through `settings`; keys never leave the host.
 */
export async function transcribeAudio(
  { settings, offline }: VoiceServiceDeps,
  request: TranscribeAudioRequest
): Promise<TranscribeAudioOutput> {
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
  const language = request.language || prefs.voiceDictationLanguage || undefined;
  const whisperServerReady = loopbackSpeechUrl(prefs.voiceWhisperServerUrl) !== null;
  if (privacyConfiguration().privateMode) {
    const kept = privateDictationBackend({
      preference: prefs.voiceDictationBackend,
      whisperServerReady,
      offlineModelInstalled: Boolean(offline && getInstalledWhisperModel(prefs.voiceOfflineSttModel)),
    });
    if (kept === 'whisper-server') {
      const text = await transcribeWithWhisperServer(prefs.voiceWhisperServerUrl, audioBytes, request.mimeType, language);
      return { text: cleanTranscript(text), backend: 'whisper-server' };
    }
    if (kept === 'none' || !offline) throw new Error('Private mode requires an installed offline Whisper model, or a speech server on this computer, for dictation. Set one up in Settings → Voice before enabling private mode.');
    const text = await offline.transcribe(audioBytes, prefs.voiceOfflineSttModel, language);
    return { text: cleanTranscript(text), backend: 'local' };
  }
  const configured = settings.configuredProviders();
  const activeProvider: ProviderId = request.activeProvider ?? settings.defaultProvider() ?? 'openai';

  const localStatus = getLocalSttStatus(prefs.voiceOfflineSttModel);
  const backend = resolveDictationBackend({
    activeProvider,
    configuredProviders: configured,
    preference: prefs.voiceDictationBackend,
    localSttAvailable: localStatus.available,
    whisperServerReady,
    groqKeyReady: Boolean(settings.speechServiceKey?.('groq')),
  });

  if (backend === 'none') {
    throw new Error(backendNotConfiguredMessage('dictation', prefs.voiceDictationBackend));
  }

  // Every backend's text goes through cleanTranscript: Whisper-family engines emit markers such as
  // [BLANK_AUDIO] for silence, which would otherwise be typed or sent to the agent as speech.
  if (backend === 'local') {
    const text = await transcribeLocally(offline, audioBytes, language, prefs.voiceOfflineSttModel);
    return { text: cleanTranscript(text), backend: 'local' };
  }

  if (backend === 'whisper-server') {
    const text = await transcribeWithWhisperServer(prefs.voiceWhisperServerUrl, audioBytes, request.mimeType, language);
    return { text: cleanTranscript(text), backend };
  }

  if (backend === 'groq') {
    const text = await transcribeWithGroq(settings.speechServiceKey?.('groq'), audioBytes, request.mimeType, language);
    return { text: cleanTranscript(text), backend };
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
