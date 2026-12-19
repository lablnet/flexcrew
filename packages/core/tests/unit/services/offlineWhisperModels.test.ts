import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  OFFLINE_WHISPER_MODEL_IDS,
  getOfflineVoiceModelSpec,
  isOfflineWhisperModelId,
  offlineModelShortName,
} from '../../../src/services/voice/offlineModels.js';
import { getInstalledWhisperModel, getOfflineModelInstallDir, writeInstalledMarker } from '../../../src/services/voice/server/offline/offlineModelStore.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';

/** The files the ONNX worker loads for a Whisper model at q8 (transformers.js). */
const WHISPER_FILES = [
  'config.json',
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
];

describe('the offline Whisper models', () => {
  it('each have a pinned speech-to-text manifest with every file the worker loads', () => {
    expect(OFFLINE_WHISPER_MODEL_IDS).toEqual(['whisper-tiny', 'whisper-base', 'whisper-small', 'whisper-large-v3-turbo']);
    for (const id of OFFLINE_WHISPER_MODEL_IDS) {
      const spec = getOfflineVoiceModelSpec(id)!;
      expect(spec.kind).toBe('stt');
      expect(spec.dtype).toBe('q8');
      expect(spec.repoId).toBe(`onnx-community/${id}`);
      expect(spec.files.map((file) => file.path)).toEqual(WHISPER_FILES);
    }
    // Smallest first, so the list reads as a ladder of size and accuracy.
    const sizes = OFFLINE_WHISPER_MODEL_IDS.map((id) => getOfflineVoiceModelSpec(id)!.estimatedBytes);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(offlineModelShortName(getOfflineVoiceModelSpec('whisper-large-v3-turbo')!)).toBe('Whisper Large v3 Turbo');
    expect(isOfflineWhisperModelId('whisper-small')).toBe(true);
    expect(isOfflineWhisperModelId('kokoro-tts')).toBe(false);
  });

  it('can be chosen in Settings, and nothing else can', () => {
    expect(preferencesSchema.parse({ voiceOfflineSttModel: 'whisper-large-v3-turbo' }).voiceOfflineSttModel).toBe('whisper-large-v3-turbo');
    expect(() => preferencesSchema.parse({ voiceOfflineSttModel: 'parakeet' })).toThrow();
  });
});

describe('which installed model transcribes', () => {
  let home: string;
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-whisper-'));
    vi.stubEnv('FLEXCREW_HOME', home);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(home, { recursive: true, force: true });
  });

  /** Lay out a model's files at their pinned sizes (sparse, so the large model costs no disk) and mark it installed. */
  function install(id: (typeof OFFLINE_WHISPER_MODEL_IDS)[number]) {
    const spec = getOfflineVoiceModelSpec(id)!;
    const dir = getOfflineModelInstallDir(id);
    for (const file of spec.files) {
      const target = path.join(dir, ...file.path.split('/'));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, '');
      fs.truncateSync(target, file.bytes);
    }
    writeInstalledMarker(spec);
  }

  it('uses the chosen model when it is installed, else the most accurate one installed', () => {
    expect(getInstalledWhisperModel('whisper-small')).toBeNull();
    install('whisper-tiny');
    install('whisper-small');
    expect(getInstalledWhisperModel('whisper-tiny')).toBe('whisper-tiny');
    expect(getInstalledWhisperModel('whisper-large-v3-turbo')).toBe('whisper-small');
    expect(getInstalledWhisperModel()).toBe('whisper-small');
  });

  it('does not count a model whose files do not match the pinned sizes', () => {
    install('whisper-small');
    fs.truncateSync(path.join(getOfflineModelInstallDir('whisper-small'), 'onnx', 'encoder_model_quantized.onnx'), 10);
    expect(getInstalledWhisperModel('whisper-small')).toBeNull();
  });
});
