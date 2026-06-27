import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getFlexCrewHome } from '@flexcrew/core';
import type { LocalSttStatus, LocalTtsStatus } from '@flexcrew/core/services/voice/index.js';
import {
  getInstalledWhisperModel,
  getOfflineModelInstallDir,
  isKokoroModelInstalled,
} from './offlineModelStore.js';

const LOCAL_STT_TIMEOUT_MS = 25_000;

function execFileAsync(
  command: string,
  args: string[],
  timeoutMs = LOCAL_STT_TIMEOUT_MS
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(command, args, { timeout: timeoutMs, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(stderr?.trim() || err.message));
        return;
      }
      resolve({ stdout: String(stdout ?? ''), stderr: String(stderr ?? '') });
    });
  });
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

  const binName = process.platform === 'win32' ? 'flexcrew-stt.exe' : 'flexcrew-stt';
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'native-bin', platformDir, binName) : '',
    path.resolve(process.cwd(), `native/desktop-control/bin/${platformDir}/${binName}`),
    path.resolve(process.cwd(), `../../native/desktop-control/bin/${platformDir}/${binName}`),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      fs.accessSync(candidate, process.platform === 'win32' ? fs.constants.F_OK : fs.constants.X_OK);
      return candidate;
    } catch {
      /* continue */
    }
  }
  return null;
}

/**
 * Inspect available offline speech-to-text backends without making any network requests.
 * Priority: downloaded ONNX Whisper worker -> local whisper-cli -> OS native helper (macOS/Windows/Linux) -> whisper CLI.
 */
export function getLocalSttStatus(preferredOnnx?: 'whisper-tiny' | 'whisper-base'): LocalSttStatus {
  const installedOnnx = getInstalledWhisperModel(preferredOnnx);
  if (installedOnnx) {
    return {
      available: true,
      engine: 'onnx-whisper',
      label: installedOnnx === 'whisper-base' ? 'Offline Whisper Base (ONNX)' : 'Offline Whisper Tiny (ONNX)',
      detail: `Running locally in background ONNX worker (${getOfflineModelInstallDir(installedOnnx)})`,
    };
  }

  const whisperCli = findExecutableInPath(['whisper-cli', 'whisper-cpp', 'main']);
  const modelFile = whisperCli ? findWhisperModelFile() : null;
  if (whisperCli && modelFile) {
    return {
      available: true,
      engine: 'whisper-cli',
      label: 'Local Whisper (whisper-cli)',
      detail: `Offline Whisper using ${path.basename(modelFile)}`,
    };
  }

  const nativeHelper = findNativeSpeechHelper();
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

  const pyWhisper = findExecutableInPath(['whisper']);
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
  wavBytes: Buffer,
  language?: string,
  preferredOnnx?: 'whisper-tiny' | 'whisper-base'
): Promise<string> {
  const status = getLocalSttStatus(preferredOnnx);
  if (!status.available) {
    throw new Error(`Offline speech-to-text is not set up. ${status.detail}`);
  }

  if (status.engine === 'onnx-whisper') {
    const modelId = getInstalledWhisperModel(preferredOnnx)!;
    const { voiceOnnxManager } = await import('./voiceOnnxManager.js');
    return voiceOnnxManager.transcribe(wavBytes, modelId, language);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-stt-'));
  const wavPath = path.join(tmpDir, `${randomUUID()}.wav`);
  fs.writeFileSync(wavPath, wavBytes, { mode: 0o600 });

  try {
    if (status.engine === 'whisper-cli') {
      const bin = findExecutableInPath(['whisper-cli', 'whisper-cpp', 'main'])!;
      const model = findWhisperModelFile()!;
      const args = ['-m', model, '-f', wavPath, '--no-timestamps', '-nt'];
      if (language?.trim() && language !== 'auto') {
        args.push('-l', language.trim().split('-')[0] ?? language.trim());
      }
      const { stdout } = await execFileAsync(bin, args);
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
      const helper = findNativeSpeechHelper()!;
      const args = language?.trim() && language !== 'auto' ? [wavPath, language.trim()] : [wavPath];
      const { stdout } = await execFileAsync(helper, args);
      const parsed = JSON.parse(stdout.trim() || '{}') as { text?: string; error?: string | null };
      if (parsed.error && !parsed.text) {
        throw new Error(parsed.error);
      }
      return (parsed.text ?? '').trim();
    }

    if (status.engine === 'whisper-python') {
      const bin = findExecutableInPath(['whisper'])!;
      const args = [wavPath, '--model', 'tiny', '--output_format', 'txt', '--output_dir', tmpDir];
      if (language?.trim() && language !== 'auto') {
        args.push('--language', language.trim().split('-')[0] ?? language.trim());
      }
      await execFileAsync(bin, args, 45_000);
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
