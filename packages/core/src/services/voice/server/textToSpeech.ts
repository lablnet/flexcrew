import { clampSpeechRate } from '../speechRate.js';
import { privacyConfiguration } from '../../privacy/runtime.js';
import { backendNotConfiguredMessage, resolveTtsBackend } from '../speechBackends.js';
import type { ProviderId } from '../../settings/types.js';
import type { SynthesizeSpeechInput, SynthesizeSpeechOutput } from '../types.js';
import { synthesizeWithMacSay } from './adapters/macos/say.js';
import { synthesizeWithOpenAICompatible } from './adapters/openai/speech.js';
import type { VoiceServiceDeps } from './ports.js';

export const MAX_TTS_TEXT_CHARS = 2400;

/** Text to speak plus the active chat provider, which the host fills in. */
export interface SynthesizeSpeechRequest extends SynthesizeSpeechInput {
  activeProvider?: ProviderId;
}

/**
 * Synthesize spoken audio for Cascade Mode replies.
 * Gracefully degrades to macOS native `say` WAV or `'system'` (renderer Web SpeechSynthesis) so Claude & Ollama work seamlessly offline.
 */
export async function synthesizeSpeech(
  { settings, offline }: VoiceServiceDeps,
  request: SynthesizeSpeechRequest
): Promise<SynthesizeSpeechOutput> {
  const text = (request.text ?? '').trim().slice(0, MAX_TTS_TEXT_CHARS);
  if (!text) {
    return { backend: 'system', text: '' };
  }

  const prefs = settings.preferences();
  const activeProvider: ProviderId = request.activeProvider ?? settings.defaultProvider() ?? 'openai';
  const rate = clampSpeechRate(request.rate ?? prefs.voiceSpeechRate);
  if (privacyConfiguration().privateMode) {
    if (!offline?.isKokoroInstalled()) throw new Error('Private mode requires an installed offline Kokoro model for speech. Download one before enabling private mode.');
    const audio = await offline.synthesize(text, request.voice || prefs.voicePreset, rate);
    if (!audio.audioBase64) throw new Error('Offline speech failed. Cloud and system speech fallback are disabled in private mode.');
    return { backend: 'local', ...audio, text };
  }
  const localTtsAvailable = offline?.isKokoroInstalled() ?? false;
  const backend = resolveTtsBackend({
    activeProvider,
    configuredProviders: settings.configuredProviders(),
    preference: prefs.voiceTtsBackend,
    localTtsAvailable,
  });

  if (backend === 'none') {
    throw new Error(backendNotConfiguredMessage('speech', prefs.voiceTtsBackend));
  }

  if (backend === 'local' && offline && localTtsAvailable) {
    try {
      const synth = await offline.synthesize(text, request.voice || prefs.voicePreset, rate);
      if (synth.audioBase64) {
        return {
          backend: 'local',
          audioBase64: synth.audioBase64,
          mimeType: synth.mimeType,
          text,
        };
      }
    } catch {
      /* Fall back cleanly below if local ONNX worker fails. */
    }
  }

  if (backend === 'openai' || backend === 'compatible') {
    const audio = await synthesizeWithOpenAICompatible(
      settings,
      backend,
      text,
      request.voice || prefs.voicePreset || 'alloy',
      rate
    );
    if (audio && audio.byteLength > 0) {
      return {
        backend,
        audioBase64: audio.toString('base64'),
        mimeType: 'audio/mpeg',
        text,
      };
    }
  }

  // Zero-download native macOS speech fallback (returns real WAV audio so Web Audio orb & waveform animate!)
  const macWav = await synthesizeWithMacSay(text, request.voice || prefs.voicePreset, rate);
  if (macWav && macWav.byteLength > 0) {
    return {
      backend: 'system',
      audioBase64: macWav.toString('base64'),
      mimeType: 'audio/wav',
      text,
    };
  }

  return { backend: 'system', text, rate };
}
