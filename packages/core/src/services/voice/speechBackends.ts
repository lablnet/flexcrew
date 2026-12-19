import type { ProviderId } from '../settings/types.js';
import type { ResolvedDictationBackend, ResolvedTtsBackend, VoiceDictationBackend, VoiceTtsBackend } from './types.js';

/** Which service understands speech (dictation) and which one speaks replies (text-to-speech). */

/**
 * Resolve the Speech-to-Text backend for dictation & Cascade calls.
 * Supports local offline STT so Claude and Ollama work cleanly with zero cloud STT keys.
 */
export function resolveDictationBackend(input: {
  /** Provider of the active chat model; null/undefined when unknown. */
  activeProvider: ProviderId | null | undefined;
  configuredProviders: ReadonlySet<ProviderId>;
  preference: VoiceDictationBackend;
  localSttAvailable?: boolean;
  /** A usable address for a speech server on this computer is saved. */
  whisperServerReady?: boolean;
  /** A Groq key for speech to text is saved. */
  groqKeyReady?: boolean;
}): ResolvedDictationBackend {
  const { activeProvider, configuredProviders, preference, localSttAvailable = false, whisperServerReady = false, groqKeyReady = false } = input;
  // Explicit choices are honoured exactly or reported unusable ('none'); never silently
  // fall through to a different (possibly cloud) provider the user did not pick.
  switch (preference) {
    case 'browser':
      return 'browser';
    case 'local':
      return localSttAvailable ? 'local' : 'none';
    // Only ever chosen by name: Automatic never sends audio to a server the user did not pick.
    case 'whisper-server':
      return whisperServerReady ? 'whisper-server' : 'none';
    // Its key is for speech only, so it too is used only when chosen.
    case 'groq':
      return groqKeyReady ? 'groq' : 'none';
    case 'openai':
    case 'compatible':
      return configuredProviders.has(preference) ? preference : 'none';
    case 'gemini':
      return configuredProviders.has('google') ? 'gemini' : 'none';
    case 'auto':
      break;
  }

  // Prefer local offline Whisper when downloaded so dictation & Cascade calls run 100% free & private by default!
  if (localSttAvailable) return 'local';
  if (activeProvider === 'openai' && configuredProviders.has('openai')) return 'openai';
  if (activeProvider === 'google' && configuredProviders.has('google')) return 'gemini';
  if (activeProvider === 'compatible' && configuredProviders.has('compatible')) return 'compatible';

  if (configuredProviders.has('openai')) return 'openai';
  if (configuredProviders.has('google')) return 'gemini';
  if (configuredProviders.has('compatible')) return 'compatible';
  return 'browser';
}

/**
 * Resolve the Text-to-Speech backend for Cascade voice replies.
 * Prefers local Kokoro neural TTS when installed for offline/Ollama setups or when no cloud TTS key exists.
 */
export function resolveTtsBackend(input: {
  /** Provider of the active chat model; null/undefined when unknown. */
  activeProvider: ProviderId | null | undefined;
  configuredProviders: ReadonlySet<ProviderId>;
  preference: VoiceTtsBackend;
  localTtsAvailable?: boolean;
}): ResolvedTtsBackend {
  const { activeProvider, configuredProviders, preference, localTtsAvailable = false } = input;
  // Same contract as dictation: explicit choices resolve exactly or to 'none'.
  switch (preference) {
    case 'system':
      return 'system';
    case 'local':
      return localTtsAvailable ? 'local' : 'none';
    case 'openai':
    case 'compatible':
      return configuredProviders.has(preference) ? preference : 'none';
    case 'auto':
      break;
  }

  // Prefer local Kokoro neural TTS when downloaded so Cascade voice replies run 100% free & offline by default!
  if (localTtsAvailable) return 'local';
  if (activeProvider === 'openai' && configuredProviders.has('openai')) return 'openai';
  if (activeProvider === 'compatible' && configuredProviders.has('compatible')) return 'compatible';
  if (configuredProviders.has('openai')) return 'openai';
  return 'system';
}

const DICTATION_LABELS: Readonly<Record<string, string>> = {
  local: 'Offline',
  'whisper-server': 'Whisper server on this computer',
  groq: 'Groq',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  compatible: 'OpenAI-compatible',
};

const SPEECH_LABELS: Readonly<Record<string, string>> = {
  local: 'Offline Kokoro',
  openai: 'OpenAI',
  compatible: 'OpenAI-compatible',
};

/**
 * Message shown when the user explicitly picked a backend that is not usable (resolution returned
 * `'none'`). `preference` is the saved setting value (`'openai'`, `'local'`, …).
 */
export function backendNotConfiguredMessage(kind: 'dictation' | 'speech', preference: string): string {
  const labels = kind === 'dictation' ? DICTATION_LABELS : SPEECH_LABELS;
  const name = labels[preference] ?? preference;
  const label = kind === 'dictation' ? 'speech-to-text' : 'text-to-speech';
  return `${name} ${label} is selected in Voice settings but not configured. Set it up in Settings → Voice & Crews or choose another backend.`;
}

/**
 * Speech to text in private mode, where the voice must stay on this computer: the speech server
 * on this computer when that is the choice and its address is usable, otherwise the installed
 * offline model, otherwise nothing.
 */
export function privateDictationBackend(input: {
  preference: VoiceDictationBackend;
  whisperServerReady: boolean;
  offlineModelInstalled: boolean;
}): 'whisper-server' | 'local' | 'none' {
  if (input.preference === 'whisper-server' && input.whisperServerReady) return 'whisper-server';
  return input.offlineModelInstalled ? 'local' : 'none';
}
