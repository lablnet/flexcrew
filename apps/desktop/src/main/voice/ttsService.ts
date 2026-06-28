import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_OPENAI_TTS_MODEL,
  FALLBACK_OPENAI_TTS_MODEL,
  clampSpeechRate,
  isNormalSpeechRate,
  macSayWordsPerMinute,
  resolveTtsBackend,
  type ResolvedTtsBackend,
} from '@flexcrew/core/services/voice/index.js';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { desktopSettings } from '../settings/settingsService.js';
import { voiceOnnxManager } from './voiceOnnxManager.js';
import { execFileAsync } from './execFileAsync.js';
import {
  backendNotConfiguredMessage,
  fetchWithModelFallback,
  getConfiguredProviders,
  openAiCompatibleCredentials,
} from './voiceProviders.js';

export const MAX_TTS_TEXT_CHARS = 2400;
const TTS_TIMEOUT_MS = 25_000;

export interface SynthesizeSpeechRequest {
  text: string;
  voice?: string;
  /** Speaking speed override (validated at the IPC boundary); defaults to the saved preference. */
  rate?: number;
  activeProvider?: ProviderId;
}

export interface SynthesizeSpeechResult {
  backend: Exclude<ResolvedTtsBackend, 'none'>;
  /** Base64-encoded MP3 audio when synthesized by a cloud/compatible backend. */
  audioBase64?: string;
  mimeType?: string;
  /** Cleaned text returned when falling back to OS SpeechSynthesis in the renderer. */
  text: string;
  /** Speaking speed for the renderer's own speech when no audio is returned. */
  rate?: number;
}

async function synthesizeWithOpenAICompatible(
  provider: 'openai' | 'compatible',
  text: string,
  voice: string,
  rate: number
): Promise<Buffer | null> {
  const { baseURL, apiKey } = openAiCompatibleCredentials(provider);
  if (!apiKey) return null;

  const models =
    provider === 'openai'
      ? [DEFAULT_OPENAI_TTS_MODEL, FALLBACK_OPENAI_TTS_MODEL]
      : [FALLBACK_OPENAI_TTS_MODEL, DEFAULT_OPENAI_TTS_MODEL];

  try {
    const outcome = await fetchWithModelFallback(models, (model) =>
      fetch(`${baseURL}/audio/speech`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          input: text,
          voice: voice || 'alloy',
          response_format: 'mp3',
          // Omitted at normal speed so strict OpenAI-compatible servers never see an unknown field.
          ...(isNormalSpeechRate(rate) ? {} : { speed: rate }),
        }),
        signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
      })
    );
    return outcome.ok ? Buffer.from(await outcome.response.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

function mapPresetToMacSayVoice(preset?: string): string {
  switch ((preset || '').toLowerCase()) {
    case 'echo':
    case 'onyx':
    case 'ash':
    case 'am_michael':
    case 'bm_george':
      return 'Daniel';
    default:
      return 'Samantha';
  }
}

/**
 * Reliable zero-download macOS offline TTS fallback using Apple's built-in `say` + `afconvert`
 * to emit a standard 22.05kHz mono WAV buffer when neither Kokoro ONNX nor OpenAI TTS is available.
 */
async function synthesizeWithMacSay(text: string, preset: string | undefined, rate: number): Promise<Buffer | null> {
  if (process.platform !== 'darwin') return null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-say-'));
  const aiffPath = path.join(tmpDir, `${randomUUID()}.aiff`);
  const wavPath = path.join(tmpDir, `${randomUUID()}.wav`);
  try {
    const voice = mapPresetToMacSayVoice(preset);
    const wpm = String(macSayWordsPerMinute(rate));
    try {
      // `--` ends option parsing so text starting with '-' is spoken, not parsed as a flag.
      await execFileAsync('/usr/bin/say', ['-v', voice, '-r', wpm, '-o', aiffPath, '--', text], { timeoutMs: TTS_TIMEOUT_MS });
    } catch {
      await execFileAsync('/usr/bin/say', ['-r', wpm, '-o', aiffPath, '--', text], { timeoutMs: TTS_TIMEOUT_MS });
    }
    await execFileAsync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@22050', aiffPath, wavPath], { timeoutMs: TTS_TIMEOUT_MS });
    if (fs.existsSync(wavPath)) {
      return fs.readFileSync(wavPath);
    }
    return null;
  } catch {
    return null;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

function describeTtsPreference(preference: string): string {
  switch (preference) {
    case 'local':
      return 'Offline Kokoro';
    case 'openai':
      return 'OpenAI';
    case 'compatible':
      return 'OpenAI-compatible';
    default:
      return preference;
  }
}

/**
 * Synthesize spoken audio for Cascade Mode replies.
 * Gracefully degrades to macOS native `say` WAV or `'system'` (renderer Web SpeechSynthesis) so Claude & Ollama work seamlessly offline.
 */
export async function synthesizeSpeech(
  request: SynthesizeSpeechRequest
): Promise<SynthesizeSpeechResult> {
  const text = (request.text ?? '').trim().slice(0, MAX_TTS_TEXT_CHARS);
  if (!text) {
    return { backend: 'system', text: '' };
  }

  const prefs = desktopSettings.snapshot().preferences;
  const activeProvider: ProviderId =
    request.activeProvider ?? desktopSettings.snapshot().defaultProvider ?? 'openai';
  const rate = clampSpeechRate(request.rate ?? prefs.voiceSpeechRate);
  const localTtsAvailable = voiceOnnxManager.isKokoroInstalled();
  const backend = resolveTtsBackend({
    activeProvider,
    configuredProviders: getConfiguredProviders(),
    preference: prefs.voiceTtsBackend,
    localTtsAvailable,
  });

  if (backend === 'none') {
    throw new Error(backendNotConfiguredMessage('speech', describeTtsPreference(prefs.voiceTtsBackend)));
  }

  if (backend === 'local' && localTtsAvailable) {
    try {
      const synth = await voiceOnnxManager.synthesize(text, request.voice || prefs.voicePreset, rate);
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
