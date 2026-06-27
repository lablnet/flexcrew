import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DEFAULT_OPENAI_TTS_MODEL,
  FALLBACK_OPENAI_TTS_MODEL,
  resolveTtsBackend,
  type VoiceTtsBackend,
} from '@flexcrew/core/services/voice/index.js';
import type { ProviderId } from '@flexcrew/core/services/settings/types.js';
import { desktopSettings } from '../settings/settingsService.js';
import { voiceOnnxManager } from './voiceOnnxManager.js';

const MAX_TTS_TEXT_CHARS = 2400;
const TTS_TIMEOUT_MS = 25_000;

export interface SynthesizeSpeechRequest {
  text: string;
  voice?: string;
  activeProvider?: ProviderId;
}

export interface SynthesizeSpeechResult {
  backend: Exclude<VoiceTtsBackend, 'auto'>;
  /** Base64-encoded MP3 audio when synthesized by a cloud/compatible backend. */
  audioBase64?: string;
  mimeType?: string;
  /** Cleaned text returned when falling back to OS SpeechSynthesis in the renderer. */
  text: string;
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

async function synthesizeWithOpenAICompatible(
  provider: 'openai' | 'compatible',
  text: string,
  voice: string
): Promise<Buffer | null> {
  const creds = desktopSettings.resolve(provider);
  const apiKey = creds.apiKey || (provider === 'compatible' ? 'dummy' : undefined);
  if (!apiKey) return null;

  const baseURL = creds.baseURL.replace(/\/$/, '');
  const models =
    provider === 'openai'
      ? [DEFAULT_OPENAI_TTS_MODEL, FALLBACK_OPENAI_TTS_MODEL]
      : [FALLBACK_OPENAI_TTS_MODEL, DEFAULT_OPENAI_TTS_MODEL];

  for (const model of models) {
    try {
      const res = await fetch(`${baseURL}/audio/speech`, {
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
        }),
        signal: AbortSignal.timeout(TTS_TIMEOUT_MS),
      });
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer();
        return Buffer.from(arrayBuf);
      }
      if (res.status !== 400 && res.status !== 404) {
        return null;
      }
    } catch {
      return null;
    }
  }
  return null;
}

function execFileAsync(command: string, args: string[], timeoutMs = TTS_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs }, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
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
async function synthesizeWithMacSay(text: string, preset?: string): Promise<Buffer | null> {
  if (process.platform !== 'darwin') return null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-say-'));
  const aiffPath = path.join(tmpDir, `${randomUUID()}.aiff`);
  const wavPath = path.join(tmpDir, `${randomUUID()}.wav`);
  try {
    const voice = mapPresetToMacSayVoice(preset);
    try {
      await execFileAsync('/usr/bin/say', ['-v', voice, '-o', aiffPath, text]);
    } catch {
      await execFileAsync('/usr/bin/say', ['-o', aiffPath, text]);
    }
    await execFileAsync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@22050', aiffPath, wavPath]);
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
  const localTtsAvailable = voiceOnnxManager.isKokoroInstalled();
  const backend = resolveTtsBackend({
    activeProvider,
    configuredProviders: getConfiguredProviders(),
    preference: prefs.voiceTtsBackend,
    localTtsAvailable,
  });

  if (backend === 'local' && localTtsAvailable) {
    try {
      const synth = await voiceOnnxManager.synthesize(text, request.voice || prefs.voicePreset);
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
      request.voice || prefs.voicePreset || 'alloy'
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
  const macWav = await synthesizeWithMacSay(text, request.voice || prefs.voicePreset);
  if (macWav && macWav.byteLength > 0) {
    return {
      backend: 'system',
      audioBase64: macWav.toString('base64'),
      mimeType: 'audio/wav',
      text,
    };
  }

  return { backend: 'system', text };
}
