/**
 * Catalog and pure formatting helpers for optional on-demand local ONNX voice models
 * (Whisper STT & Kokoro-82M TTS). Zero API key required; downloaded transparently to
 * `$FLEXCREW_HOME/models/voice/`.
 */

export type OfflineVoiceModelId = 'whisper-tiny' | 'whisper-base' | 'kokoro-tts';

/** One file the runtime loads from a pinned model revision, with its expected digest. */
export interface OfflineModelFile {
  /** Repository-relative path (e.g. `onnx/encoder_model_quantized.onnx`). */
  path: string;
  /** Lowercase hex SHA-256 of the file contents. */
  sha256: string;
  /** Exact byte size. */
  bytes: number;
}

export interface OfflineVoiceModelSpec {
  id: OfflineVoiceModelId;
  kind: 'stt' | 'tts';
  name: string;
  tagline: string;
  /** Plain-English explanation shown to the user before downloading. */
  whatItDownloads: string;
  /** Public Hugging Face repository ID. */
  repoId: string;
  /** Immutable commit SHA every file is fetched from; never a moving branch like `main`. */
  revision: string;
  /** Public HTTPS source URL shown transparently to the user. */
  sourceUrl: string;
  license: string;
  /** Every file the ONNX worker loads for this model at `dtype`, with expected digests. */
  files: readonly OfflineModelFile[];
  /** Human size label derived from `files`. */
  estimatedSizeLabel: string;
  /** Sum of `files[].bytes`. */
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

/** Outcome of checking a downloaded file against its pinned manifest entry. */
export type OfflineModelFileVerification =
  | { ok: true }
  | { ok: false; reason: 'size-mismatch' | 'hash-mismatch' | 'invalid-digest'; message: string };

/**
 * Compare a downloaded file's measured SHA-256 and size with its manifest entry.
 * Pure: the caller hashes the bytes (e.g. with `node:crypto`) and must delete the file
 * and refuse to load the model on any failure.
 */
export function verifyOfflineModelFile(
  expected: OfflineModelFile,
  actualSha256: string,
  actualBytes: number
): OfflineModelFileVerification {
  const digest = actualSha256.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(digest)) {
    return { ok: false, reason: 'invalid-digest', message: `${expected.path}: digest is not a SHA-256 hex string.` };
  }
  if (actualBytes !== expected.bytes) {
    return {
      ok: false,
      reason: 'size-mismatch',
      message: `${expected.path}: expected ${expected.bytes} bytes, got ${actualBytes}.`,
    };
  }
  if (digest !== expected.sha256) {
    return { ok: false, reason: 'hash-mismatch', message: `${expected.path}: SHA-256 does not match the pinned revision.` };
  }
  return { ok: true };
}

/** Build the immutable download URL for one manifest file at the model's pinned revision. */
export function offlineModelFileUrl(spec: Pick<OfflineVoiceModelSpec, 'repoId' | 'revision'>, file: OfflineModelFile): string {
  const encodedPath = file.path.split('/').map(encodeURIComponent).join('/');
  return `https://huggingface.co/${spec.repoId}/resolve/${spec.revision}/${encodedPath}`;
}

type SpecInput = Omit<OfflineVoiceModelSpec, 'estimatedSizeLabel' | 'estimatedBytes' | 'tagline'> & {
  /** Tagline prefix; the derived size label is appended. */
  taglineBase: string;
};

/** Derive the size fields from the pinned file list so labels can never drift from reality. */
function defineModel(input: SpecInput): OfflineVoiceModelSpec {
  const { taglineBase, ...rest } = input;
  const estimatedBytes = rest.files.reduce((sum, file) => sum + file.bytes, 0);
  const estimatedSizeLabel = `~${formatByteSize(estimatedBytes)}`;
  return Object.freeze({
    ...rest,
    files: Object.freeze(rest.files.map((file) => Object.freeze({ ...file }))),
    tagline: `${taglineBase} (${estimatedSizeLabel})`,
    estimatedBytes,
    estimatedSizeLabel,
  });
}

/*
 * Pinned manifests. Revisions and digests come from the Hugging Face API
 * (`/api/models/<repo>/revision/main`, then `/api/models/<repo>/tree/<sha>?recursive=1`
 * for LFS sha256/size; small non-LFS files were hashed from `/resolve/<sha>/<path>`).
 * File lists match what transformers.js loads for `dtype: 'q8'` (the `_quantized`
 * ONNX suffix): Whisper ASR needs config, generation config, preprocessor and tokenizer
 * files plus the merged decoder and encoder; Kokoro needs config, tokenizer and the
 * single model (kokoro-js ships its voice embeddings inside the npm package in Node).
 * To upgrade, update the revision and every digest together.
 */
export const OFFLINE_VOICE_MODELS: readonly OfflineVoiceModelSpec[] = Object.freeze([
  defineModel({
    id: 'whisper-tiny',
    kind: 'stt',
    name: 'Whisper Tiny (Offline Speech-to-Text)',
    taglineBase: 'Fast & lightweight',
    whatItDownloads:
      'Quantized OpenAI Whisper Tiny ONNX encoder, decoder, and tokenizer weights for fast offline dictation and Cascade voice calls on macOS, Windows, and Linux.',
    repoId: 'onnx-community/whisper-tiny',
    revision: 'ff4177021cc41f7db950912b73ea4fdf7d01d8e7',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-tiny',
    license: 'MIT',
    dtype: 'q8',
    files: [
      { path: 'config.json', bytes: 2243, sha256: '46aeea0a406afbeb563fc8e59ca10609203df4299af6a83f73752fef369efd2d' },
      { path: 'generation_config.json', bytes: 3772, sha256: 'f5c67e5a4f7102f8cb4d058bc95da276bbc19eeec997267c3bb0f25ef68facd1' },
      { path: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'tokenizer_config.json', bytes: 282683, sha256: '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce' },
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 10124990, sha256: '2af4a414ca47aa30f61246017e5fe82b0a8d229281d1255ba666a2a7f6b84d19' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 30719241, sha256: '25e807a962b6349356d0ea5d0dfe530b7e5bf0e2a484aeca0359d03143faddd3' },
    ],
  }),
  defineModel({
    id: 'whisper-base',
    kind: 'stt',
    name: 'Whisper Base (Higher Accuracy STT)',
    taglineBase: 'Better multilingual accuracy',
    whatItDownloads:
      'Quantized OpenAI Whisper Base ONNX encoder, decoder, and tokenizer weights for improved accuracy on accents, technical terms, and multiple languages.',
    repoId: 'onnx-community/whisper-base',
    revision: '27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-base',
    license: 'MIT',
    dtype: 'q8',
    files: [
      { path: 'config.json', bytes: 2243, sha256: 'f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b' },
      { path: 'generation_config.json', bytes: 3832, sha256: '61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0' },
      { path: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'tokenizer_config.json', bytes: 282682, sha256: '2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573' },
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 23201314, sha256: '5862993336bf33acd23736071aae2b32261d3b1b2f37780194460d4ef974dd46' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 53693315, sha256: 'fa3ef9902734ce5ae6f9ef2bdb2ba9a6c4b5785b09f4f420ce036573dc9d090b' },
    ],
  }),
  defineModel({
    id: 'kokoro-tts',
    kind: 'tts',
    name: 'Kokoro 82M (Natural Offline Voice)',
    taglineBase: 'Human-like local TTS',
    whatItDownloads:
      'Quantized Kokoro-82M v1.0 ONNX neural speech synthesis model and tokenizer for natural spoken replies in Cascade calls with Claude, Ollama, or any model (voice embeddings ship with the app).',
    repoId: 'onnx-community/Kokoro-82M-v1.0-ONNX',
    revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231',
    sourceUrl: 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX',
    license: 'Apache 2.0',
    dtype: 'q8',
    files: [
      { path: 'config.json', bytes: 44, sha256: 'df34b4f930b23447cd4dc410fabfb42eb3f24e803e6c3f97d618fb359380a36f' },
      { path: 'tokenizer.json', bytes: 3497, sha256: '77a02c8e164413299b4b4c403b14f8e0e1c1b727db4d46a09d6327b861060a34' },
      { path: 'tokenizer_config.json', bytes: 113, sha256: 'be1cb066d6ef6b074b3f15e6a6dd21ac88ff3cdaedf325f0aaed686c70f75d20' },
      { path: 'onnx/model_quantized.onnx', bytes: 92361116, sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478' },
    ],
  }),
]);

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
