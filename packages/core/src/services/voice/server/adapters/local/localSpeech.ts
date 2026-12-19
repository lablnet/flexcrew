import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getFlexCrewHome } from '../../../../../paths/flexcrewPaths.js';
import type { LocalSttStatus, LocalTtsStatus } from '../../../types.js';
import { getOfflineVoiceModelSpec, offlineModelShortName, type OfflineWhisperModelId } from '../../../offlineModels.js';
import {
  getInstalledWhisperModel,
  getOfflineModelInstallDir,
  isKokoroModelInstalled,
} from '../../offline/offlineModelStore.js';
import { execFileAsync } from '../../execFileAsync.js';
import type { OfflineSpeechEngine } from '../../ports.js';

const LOCAL_STT_TIMEOUT_MS = 25_000;
/** External tools rarely change; re-scan PATH at most this often (install/remove of ONNX models invalidates). */
const DETECTION_TTL_MS = 60_000;

/**
 * BCP-47-ish language tag (`en`, `en-US`, `zh-Hant-TW`) or `auto`. Validated before it reaches any
 * helper's argv, so a value can never be parsed as an option.
 */
const LANGUAGE_TAG = /^(?:auto|[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,3})$/;

/** Validate a dictation language; returns `undefined` for empty/`auto`, throws on anything else malformed. */
export function normalizeDictationLanguage(language: string | undefined): string | undefined {
  const trimmed = language?.trim();
  if (!trimmed || trimmed === 'auto') return undefined;
  if (!LANGUAGE_TAG.test(trimmed)) throw new Error('Dictation language must be a language tag such as "en" or "en-US".');
  return trimmed;
}

/** Where packaged/dev builds keep the native speech helper (injected by the host at startup). */
export interface LocalSpeechPaths {
  packaged: boolean;
  /** `process.resourcesPath` (packaged builds). */
  resourcesPath?: string;
  /** Development builds: the folder that holds the built helpers (`native/voice-stt/bin`). The host knows its own repository layout; core does not. */
  devBinRoot?: string;
}

let speechPaths: LocalSpeechPaths | null = null;

/** Configure helper lookup once from the host; without it no native helper is used (never cwd-relative). */
export function configureLocalSpeechPaths(paths: LocalSpeechPaths): void {
  speechPaths = paths;
  invalidateLocalSpeechDetection();
}

interface DetectedTools {
  at: number;
  whisperCli: string | null;
  whisperModel: string | null;
  nativeHelper: string | null;
  pythonWhisper: string | null;
}

let detected: DetectedTools | null = null;

/** Drop cached detection (call after offline models are installed or removed). */
export function invalidateLocalSpeechDetection(): void {
  detected = null;
}

function detectTools(): DetectedTools {
  if (detected && Date.now() - detected.at < DETECTION_TTL_MS) return detected;
  // `main` (whisper.cpp's old example binary name) is deliberately not accepted: too generic.
  const whisperCli = findExecutableInPath(['whisper-cli', 'whisper-cpp']);
  detected = {
    at: Date.now(),
    whisperCli,
    whisperModel: whisperCli ? findWhisperModelFile() : null,
    nativeHelper: findNativeSpeechHelper(),
    pythonWhisper: findExecutableInPath(['whisper']),
  };
  return detected;
}

function findExecutableInPath(names: string[]): string | null {
  const pathEnv = process.env.PATH ?? '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const name of names) {
    for (const dir of dirs) {
      for (const ext of exts) {
        const candidate = path.join(dir, `${name}${ext}`);
        try {
          fs.accessSync(candidate, fs.constants.X_OK);
          return candidate;
        } catch {
          /* continue */
        }
      }
    }
  }
  return null;
}

function findWhisperModelFile(): string | null {
  const dirs = [
    path.join(getFlexCrewHome(), 'models', 'voice'),
    path.join(os.homedir(), '.cache', 'whisper'),
    '/opt/homebrew/share/whisper-cpp',
    '/usr/local/share/whisper-cpp',
  ];
  const preferred = [
    'ggml-base.en.bin',
    'ggml-base.bin',
    'ggml-small.en.bin',
    'ggml-small.bin',
    'ggml-tiny.en.bin',
    'ggml-tiny.bin',
  ];

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    for (const file of preferred) {
      const full = path.join(dir, file);
      if (fs.existsSync(full)) return full;
    }
    try {
      const anyBin = fs.readdirSync(dir).find((f) => f.endsWith('.bin') && f.includes('ggml'));
      if (anyBin) return path.join(dir, anyBin);
    } catch {
      /* ignore */
    }
  }
  return null;
}

function findNativeSpeechHelper(): string | null {
  const platformDir =
    process.platform === 'darwin'
      ? 'darwin'
      : process.platform === 'win32'
        ? 'win32'
        : process.platform === 'linux'
          ? 'linux'
          : null;
  if (!platformDir) return null;

  if (!speechPaths) return null;
  const binName = process.platform === 'win32' ? 'flexcrew-stt.exe' : 'flexcrew-stt';
  // Packaged: electron-builder copies native/voice-stt/bin to resources/voice-stt-bin.
  const binRoot = speechPaths.packaged
    ? speechPaths.resourcesPath && path.join(speechPaths.resourcesPath, 'voice-stt-bin')
    : speechPaths.devBinRoot;
  if (!binRoot) return null;
  const candidate = path.join(binRoot, platformDir, binName);
  try {
    fs.accessSync(candidate, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
    return fs.statSync(candidate).isFile() ? candidate : null;
  } catch {
    return null;
  }
}

/**
 * Inspect available offline speech-to-text backends without making any network requests.
 * Priority: downloaded ONNX Whisper worker -> local whisper-cli -> OS native helper (macOS/Windows/Linux) -> whisper CLI.
 */
export function getLocalSttStatus(preferredOnnx?: OfflineWhisperModelId): LocalSttStatus {
  const installedOnnx = getInstalledWhisperModel(preferredOnnx);
  if (installedOnnx) {
    return {
      available: true,
      engine: 'onnx-whisper',
      label: `Offline ${offlineModelShortName(getOfflineVoiceModelSpec(installedOnnx)!)} (ONNX)`,
      detail: `Running locally in background ONNX worker (${getOfflineModelInstallDir(installedOnnx)})`,
    };
  }

  const tools = detectTools();
  const whisperCli = tools.whisperCli;
  const modelFile = tools.whisperModel;
  if (whisperCli && modelFile) {
    return {
      available: true,
      engine: 'whisper-cli',
      label: 'Local Whisper (whisper-cli)',
      detail: `Offline Whisper using ${path.basename(modelFile)}`,
    };
  }

  const nativeHelper = tools.nativeHelper;
  if (nativeHelper) {
    if (process.platform === 'darwin') {
      return {
        available: true,
        engine: 'macos-speech',
        label: 'macOS On-Device Speech',
        detail: 'Private offline Apple Speech recognition (no API key required)',
      };
    }
    if (process.platform === 'win32') {
      return {
        available: true,
        engine: 'windows-speech',
        label: 'Windows On-Device Speech',
        detail: 'Private offline Windows System.Speech recognition (no API key required)',
      };
    }
    if (process.platform === 'linux') {
      return {
        available: true,
        engine: 'linux-speech',
        label: 'Linux Native Speech Helper',
        detail: 'Offline Linux speech recognition via flexcrew-stt helper',
      };
    }
  }

  const pyWhisper = tools.pythonWhisper;
  if (pyWhisper) {
    return {
      available: true,
      engine: 'whisper-python',
      label: 'Local Whisper CLI',
      detail: `Using local binary at ${pyWhisper}`,
    };
  }

  return {
    available: false,
    engine: 'none',
    label: 'Not downloaded',
    detail: 'Download Whisper Tiny (~75 MB) below in Settings → Voice & Crews for free offline speech-to-text on macOS, Windows, and Linux.',
  };
}

/** Inspect whether the local Kokoro-82M ONNX neural TTS model is downloaded and ready. */
export function getLocalTtsStatus(): LocalTtsStatus {
  if (isKokoroModelInstalled()) {
    return {
      available: true,
      engine: 'onnx-kokoro',
      label: 'Kokoro 82M (Offline Neural Voice)',
      detail: `Running locally in background ONNX worker (${getOfflineModelInstallDir('kokoro-tts')})`,
    };
  }
  return {
    available: false,
    engine: 'none',
    label: 'Not downloaded',
    detail: 'Download Kokoro 82M (~92 MB) below for natural offline voices with Claude and Ollama.',
  };
}

/**
 * Transcribe a 16kHz WAV buffer completely offline using the best detected local engine.
 */
export async function transcribeLocally(
  offline: OfflineSpeechEngine | null,
  wavBytes: Buffer,
  language?: string,
  preferredOnnx?: OfflineWhisperModelId
): Promise<string> {
  const status = getLocalSttStatus(preferredOnnx);
  if (!status.available) {
    throw new Error(`Offline speech-to-text is not set up. ${status.detail}`);
  }
  // Validated before use in any argv below; `primary` is the bare language subtag (e.g. `en`).
  const tag = normalizeDictationLanguage(language);
  const primary = tag?.split('-')[0];

  if (status.engine === 'onnx-whisper') {
    const modelId = getInstalledWhisperModel(preferredOnnx)!;
    if (!offline) throw new Error('Offline Whisper is downloaded but this host cannot run the offline speech worker.');
    return offline.transcribe(wavBytes, modelId, tag);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-stt-'));
  const wavPath = path.join(tmpDir, `${randomUUID()}.wav`);
  fs.writeFileSync(wavPath, wavBytes, { mode: 0o600 });

  const tools = detectTools();
  try {
    if (status.engine === 'whisper-cli' && tools.whisperCli && tools.whisperModel) {
      const args = ['-m', tools.whisperModel, '-f', wavPath, '--no-timestamps', '-nt'];
      if (primary) args.push('-l', primary);
      const { stdout } = await execFileAsync(tools.whisperCli, args, { timeoutMs: LOCAL_STT_TIMEOUT_MS });
      return stdout
        .split('\n')
        .map((line) => line.replace(/^\[[^\]]+\]\s*/, '').trim())
        .filter(Boolean)
        .join(' ')
        .trim();
    }

    if (
      status.engine === 'macos-speech' ||
      status.engine === 'windows-speech' ||
      status.engine === 'linux-speech'
    ) {
      if (!tools.nativeHelper) throw new Error('The native speech helper is no longer available.');
      // The helper takes positional arguments only (no `--` support); both are validated:
      // wavPath is our absolute temp path and the tag cannot start with '-'.
      const args = tag ? [wavPath, tag] : [wavPath];
      let stdout: string;
      try {
        ({ stdout } = await execFileAsync(tools.nativeHelper, args, { timeoutMs: LOCAL_STT_TIMEOUT_MS }));
      } catch (error) {
        // Exit 7: the OS has no on-device recognizer for this locale. Never retry with a server
        // recognizer (`--allow-server`) — there is no user opt-in for sending audio off-device.
        if ((error as { exitCode?: number }).exitCode === 7) {
          throw new Error(
            `On-device speech recognition is not available for ${tag ?? 'this language'}. Download an offline Whisper model in Settings → Voice & Crews or choose another dictation language.`
          );
        }
        throw error;
      }
      const parsed = JSON.parse(stdout.trim() || '{}') as { text?: string; error?: string | null };
      if (parsed.error && !parsed.text) {
        throw new Error(parsed.error);
      }
      return (parsed.text ?? '').trim();
    }

    if (status.engine === 'whisper-python' && tools.pythonWhisper) {
      const args = ['--model', 'tiny', '--output_format', 'txt', '--output_dir', tmpDir];
      if (primary) args.push('--language', primary);
      // argparse: `--` ends options so the audio path is always positional.
      args.push('--', wavPath);
      await execFileAsync(tools.pythonWhisper, args, { timeoutMs: 45_000 });
      const txtPath = wavPath.replace(/\.wav$/, '.txt');
      return fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8').trim() : '';
    }

    throw new Error('No local speech engine available.');
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore cleanup failures */
    }
  }
}
