/**
 * Catalog and pure formatting helpers for optional on-demand local ONNX voice models
 * (Whisper STT & Kokoro-82M TTS). Zero API key required; downloaded transparently to
 * `$FLEXCREW_HOME/models/voice/`.
 */

export type OfflineVoiceModelId = 'whisper-tiny' | 'whisper-base' | 'kokoro-tts';

export interface OfflineVoiceModelSpec {
  id: OfflineVoiceModelId;
  kind: 'stt' | 'tts';
  name: string;
  tagline: string;
  /** Plain-English explanation shown to the user before downloading. */
  whatItDownloads: string;
  /** Public Hugging Face repository ID. */
  repoId: string;
  /** Public HTTPS source URL shown transparently to the user. */
  sourceUrl: string;
  license: string;
  estimatedSizeLabel: string;
  estimatedBytes: number;
  dtype: 'q8' | 'fp32';
}

export type OfflineModelDownloadStatus =
  | 'not-installed'
  | 'downloading'
  | 'loading'
  | 'ready'
  | 'error';

export interface OfflineVoiceModelState {
  spec: OfflineVoiceModelSpec;
  installed: boolean;
  /** Exact local directory where files are stored on disk. */
  installDir: string;
  /** Actual bytes currently stored on disk when installed. */
  installedBytes: number;
  status: OfflineModelDownloadStatus;
  /** Currently downloading filename inside the repo (e.g. `onnx/encoder_model_quantized.onnx`). */
  currentFile?: string;
  loadedBytes?: number;
  totalBytes?: number;
  /** Overall download progress 0..100. */
  percent?: number;
  error?: string;
}

export interface OfflineModelsSnapshot {
  cacheRootDir: string;
  models: OfflineVoiceModelState[];
}

export const OFFLINE_VOICE_MODELS: readonly OfflineVoiceModelSpec[] = [
  {
    id: 'whisper-tiny',
    kind: 'stt',
    name: 'Whisper Tiny (Offline Speech-to-Text)',
    tagline: 'Fast & lightweight (~75 MB)',
    whatItDownloads:
      'Quantized OpenAI Whisper Tiny ONNX encoder, decoder, and tokenizer weights for fast offline dictation and Cascade voice calls on macOS, Windows, and Linux.',
    repoId: 'onnx-community/whisper-tiny',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-tiny',
    license: 'MIT',
    estimatedSizeLabel: '~75 MB',
    estimatedBytes: 75 * 1024 * 1024,
    dtype: 'q8',
  },
  {
    id: 'whisper-base',
    kind: 'stt',
    name: 'Whisper Base (Higher Accuracy STT)',
    tagline: 'Better multilingual accuracy (~145 MB)',
    whatItDownloads:
      'Quantized OpenAI Whisper Base ONNX encoder, decoder, and tokenizer weights for improved accuracy on accents, technical terms, and multiple languages.',
    repoId: 'onnx-community/whisper-base',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-base',
    license: 'MIT',
    estimatedSizeLabel: '~145 MB',
    estimatedBytes: 145 * 1024 * 1024,
    dtype: 'q8',
  },
  {
    id: 'kokoro-tts',
    kind: 'tts',
    name: 'Kokoro 82M (Natural Offline Voice)',
    tagline: 'Human-like local TTS (~92 MB)',
    whatItDownloads:
      'Quantized Kokoro-82M v1.0 ONNX neural speech synthesis model and voice embeddings for natural spoken replies in Cascade calls with Claude, Ollama, or any model.',
    repoId: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    sourceUrl: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX',
    license: 'Apache 2.0',
    estimatedSizeLabel: '~92 MB',
    estimatedBytes: 92 * 1024 * 1024,
    dtype: 'q8',
  },
] as const;

export function getOfflineVoiceModelSpec(id: string): OfflineVoiceModelSpec | undefined {
  return OFFLINE_VOICE_MODELS.find((m) => m.id === id);
}

/** Valid Kokoro-82M voice IDs bundled in Kokoro v1.0. */
export const KOKORO_VOICE_IDS = new Set([
  'af_heart',
  'af_bella',
  'af_nicole',
  'af_sarah',
  'af_sky',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bf_isabella',
  'bm_george',
  'bm_lewis',
]);

/** Map any FlexCrew voice preset name (OpenAI/Gemini/Kokoro) to a valid Kokoro voice ID. */
export function mapVoicePresetToKokoro(preset?: string): string {
  const clean = (preset ?? '').trim();
  if (KOKORO_VOICE_IDS.has(clean)) return clean;
  switch (clean.toLowerCase()) {
    case 'coral':
    case 'aoede':
    case 'shimmer':
      return 'af_bella';
    case 'sage':
    case 'kore':
      return 'bf_emma';
    case 'ash':
    case 'charon':
    case 'fenrir':
      return 'bm_george';
    case 'verse':
    case 'puck':
    case 'echo':
      return 'am_michael';
    default:
      return 'af_heart';
  }
}

/** Format byte counts cleanly for transparent download & disk usage indicators. */
export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
