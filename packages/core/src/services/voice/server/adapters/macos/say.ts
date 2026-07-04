import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { macSayWordsPerMinute } from '../../../speechRate.js';
import { execFileAsync } from '../../execFileAsync.js';
import { TEXT_TO_SPEECH_TIMEOUT_MS } from '../http.js';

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
export async function synthesizeWithMacSay(text: string, preset: string | undefined, rate: number): Promise<Buffer | null> {
  if (process.platform !== 'darwin') return null;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-say-'));
  const aiffPath = path.join(tmpDir, `${randomUUID()}.aiff`);
  const wavPath = path.join(tmpDir, `${randomUUID()}.wav`);
  try {
    const voice = mapPresetToMacSayVoice(preset);
    const wpm = String(macSayWordsPerMinute(rate));
    try {
      // `--` ends option parsing so text starting with '-' is spoken, not parsed as a flag.
      await execFileAsync('/usr/bin/say', ['-v', voice, '-r', wpm, '-o', aiffPath, '--', text], { timeoutMs: TEXT_TO_SPEECH_TIMEOUT_MS });
    } catch {
      await execFileAsync('/usr/bin/say', ['-r', wpm, '-o', aiffPath, '--', text], { timeoutMs: TEXT_TO_SPEECH_TIMEOUT_MS });
    }
    await execFileAsync('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@22050', aiffPath, wavPath], { timeoutMs: TEXT_TO_SPEECH_TIMEOUT_MS });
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
