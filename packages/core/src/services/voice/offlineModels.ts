import { formatByteSize } from '../../utils/byteSize.js';
/**
 * Catalog and pure formatting helpers for optional on-demand local ONNX voice models
 * (Whisper STT & Kokoro-82M TTS). Zero API key required; downloaded transparently to
 * `$FLEXCREW_HOME/models/voice/`.
 */

/** The offline speech-to-text models, smallest first. */
export const OFFLINE_WHISPER_MODEL_IDS = ['whisper-tiny', 'whisper-base', 'whisper-small', 'whisper-large-v3-turbo'] as const;
export type OfflineWhisperModelId = (typeof OFFLINE_WHISPER_MODEL_IDS)[number];
export type OfflineVoiceModelId = OfflineWhisperModelId | 'kokoro-tts';

export function isOfflineWhisperModelId(id: unknown): id is OfflineWhisperModelId {
  return typeof id === 'string' && (OFFLINE_WHISPER_MODEL_IDS as readonly string[]).includes(id);
}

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
    id: 'whisper-small',
    kind: 'stt',
    name: 'Whisper Small (Accurate Offline STT)',
    taglineBase: 'Clearly better on accents and other languages, still quick on most computers',
    whatItDownloads:
      'Quantized OpenAI Whisper Small ONNX encoder, decoder, and tokenizer weights. More accurate than Base for accents, names and languages other than English; transcription takes a little longer.',
    repoId: 'onnx-community/whisper-small',
    revision: '36050c46d777d46dc4b5f43f6d90574fc38f8732',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-small',
    license: 'MIT',
    dtype: 'q8',
    files: [
      { path: 'config.json', bytes: 2227, sha256: '457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18' },
      { path: 'generation_config.json', bytes: 3893, sha256: 'f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0' },
      { path: 'preprocessor_config.json', bytes: 339, sha256: 'a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d' },
      { path: 'tokenizer.json', bytes: 2480466, sha256: '27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566' },
      { path: 'tokenizer_config.json', bytes: 282683, sha256: '2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce' },
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 92326160, sha256: 'a43a83f3c5361cd591cfa7c36f14b43cf7cb22f47a415cc14a8d557be800fa92' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 156750845, sha256: 'ec07c3cbb64172c39791e26ee870a65ac22b458c36722bfe2776b3dbf741e0c9' },
    ],
  }),
  defineModel({
    id: 'whisper-large-v3-turbo',
    kind: 'stt',
    name: 'Whisper Large v3 Turbo (Most Accurate Offline STT)',
    taglineBase: 'Close to cloud accuracy; needs a fast computer and about 2 GB of memory',
    whatItDownloads:
      'Quantized OpenAI Whisper Large v3 Turbo ONNX encoder, decoder, and tokenizer weights. The most accurate offline option, in many languages; it is a large download and noticeably slower on older computers.',
    repoId: 'onnx-community/whisper-large-v3-turbo',
    revision: '360ebcde2559d60bb474678be3c1de9ef347d01a',
    sourceUrl: 'https://huggingface.co/onnx-community/whisper-large-v3-turbo',
    license: 'MIT',
    dtype: 'q8',
    files: [
      { path: 'config.json', bytes: 1332, sha256: '35cd83669f75bc2867f3b3a4461850392d5e308cd6ea951c3700539883c28df1' },
      { path: 'generation_config.json', bytes: 3897, sha256: '16f95291d2f47c944d3c2b19390bba7965666555c1ea2a0bdc850d1fab45612f' },
      { path: 'preprocessor_config.json', bytes: 340, sha256: '7ccc62c6f2765af1f3b46c00c9b5894426835a05021c8b9c01eecb6dfb542711' },
      { path: 'tokenizer.json', bytes: 2480617, sha256: '6d8cbd7cd0d8d5815e478dac67b85a26bbe77c1f5e0c6d76d1ce2abc0e5f21ca' },
      { path: 'tokenizer_config.json', bytes: 282843, sha256: '844b642c73a91359722f47b35705f7174686df33d252695d8572cf9ac03a6389' },
      { path: 'onnx/encoder_model_quantized.onnx', bytes: 644822195, sha256: 'd2f853dc3254fdc0079f55dd4433ea716ac98ec5574d3b475f288f2a77cebba9' },
      { path: 'onnx/decoder_model_merged_quantized.onnx', bytes: 439936716, sha256: '61481bd3be3a445d5a4b9070e8f8b2c6cc4fbbbbdc9f0e7ed048a132b8b84e0d' },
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

/** A model's name without its explanation in brackets ("Whisper Small"). */
export function offlineModelShortName(spec: Pick<OfflineVoiceModelSpec, 'name'>): string {
  return spec.name.replace(/\s*\(.*\)\s*$/, '');
}
