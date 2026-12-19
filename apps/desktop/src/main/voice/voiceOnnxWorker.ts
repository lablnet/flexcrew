import { env, pipeline } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import { mapVoicePresetToKokoro } from '@flexcrew/core/services/voice/kokoroVoices.js';
import { getOfflineVoiceModelSpec, type OfflineVoiceModelId, type OfflineWhisperModelId } from '@flexcrew/core/services/voice/offlineModels.js';
// Imported by file, not the server barrel, so the worker bundle stays limited to the codec.
import { decodeWavToMono16k, encodeFloat32ToWav } from '@flexcrew/core/services/voice/server/offline/wavCodec.js';
import { VOICE_MODELS_DIR_ENV } from './voiceWorkerEnv.js';
import { privacyPreferencesSchema } from '@flexcrew/core/services/privacy/policy.js';
import { configurePrivacy } from '@flexcrew/core/services/privacy/runtime.js';
import { installPrivateNodeBoundary } from '@flexcrew/core/services/privacy/nodeBoundary.js';

// This worker is inference-only in every mode. No provider or download network channel is available.
configurePrivacy({ ...privacyPreferencesSchema.parse({ privateMode: true }), providers: [] });
installPrivateNodeBoundary();

/*
 * Offline voice inference worker (Electron utilityProcess).
 *
 * Inference only: model files are downloaded and SHA-256-verified by the host before the install
 * marker is written, and this process loads them strictly from local disk. The transformers.js
 * environment is configured once at startup (never per request), and requests run one at a time.
 */

interface WorkerTranscribeMsg {
  id: string;
  type: 'transcribe';
  modelId: OfflineWhisperModelId;
  wavBase64: string;
  language?: string;
}

interface WorkerSynthesizeMsg {
  id: string;
  type: 'synthesize';
  text: string;
  voice?: string;
  /** Speaking speed (1 = normal), already clamped by the host. */
  speed?: number;
}

interface WorkerUnloadMsg {
  id: string;
  type: 'unload';
  modelId?: OfflineVoiceModelId;
}

type WorkerRequest = WorkerTranscribeMsg | WorkerSynthesizeMsg | WorkerUnloadMsg;

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>;

const modelsDir = process.env[VOICE_MODELS_DIR_ENV] ?? '';
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.useFSCache = false;
env.localModelPath = modelsDir;

const asrCache = new Map<string, AsrPipeline>();
let kokoroInstance: KokoroTTS | null = null;

function post(payload: Record<string, unknown>): void {
  const port = (process as unknown as { parentPort?: { postMessage: (msg: unknown) => void } }).parentPort;
  port?.postMessage(payload);
}

async function ensureAsrPipeline(modelId: OfflineWhisperModelId): Promise<AsrPipeline> {
  const cached = asrCache.get(modelId);
  if (cached) return cached;
  const spec = getOfflineVoiceModelSpec(modelId);
  if (!spec) throw new Error(`Unknown offline speech model: ${modelId}`);
  const loaded = (await pipeline('automatic-speech-recognition', spec.repoId, {
    dtype: spec.dtype,
    device: 'cpu',
    revision: spec.revision,
    local_files_only: true,
  })) as unknown as AsrPipeline;
  asrCache.set(modelId, loaded);
  return loaded;
}

async function ensureKokoro(): Promise<KokoroTTS> {
  if (kokoroInstance) return kokoroInstance;
  const spec = getOfflineVoiceModelSpec('kokoro-tts')!;
  kokoroInstance = await KokoroTTS.from_pretrained(spec.repoId, {
    dtype: spec.dtype,
    device: 'cpu',
    ...({ revision: spec.revision, local_files_only: true } as Record<string, unknown>),
  });
  return kokoroInstance;
}

async function handleRequest(msg: WorkerRequest): Promise<void> {
  try {
    if (!modelsDir) throw new Error('Offline voice models directory is not configured.');

    if (msg.type === 'unload') {
      if (!msg.modelId || msg.modelId === 'kokoro-tts') kokoroInstance = null;
      if (!msg.modelId) asrCache.clear();
      else if (msg.modelId !== 'kokoro-tts') asrCache.delete(msg.modelId);
      post({ type: 'result', id: msg.id, data: { ok: true } });
      return;
    }

    if (msg.type === 'transcribe') {
      const { samples } = decodeWavToMono16k(Buffer.from(msg.wavBase64, 'base64'));
      if (samples.length < 1600) {
        post({ type: 'result', id: msg.id, data: { text: '' } });
        return;
      }
      const asr = await ensureAsrPipeline(msg.modelId);
      const opts: Record<string, unknown> = { task: 'transcribe' };
      if (msg.language?.trim() && msg.language !== 'auto') opts.language = msg.language.trim().split('-')[0];
      const output = await asr(samples, opts);
      const text = Array.isArray(output)
        ? output.map((item) => item?.text ?? '').join(' ').trim()
        : String(output?.text ?? '').trim();
      post({ type: 'result', id: msg.id, data: { text } });
      return;
    }

    if (msg.type === 'synthesize') {
      const tts = await ensureKokoro();
      const voice = mapVoicePresetToKokoro(msg.voice);
      const rawAudio = await tts.generate(msg.text, { voice: voice as never, speed: msg.speed ?? 1 });
      const wavBuf = encodeFloat32ToWav(rawAudio.audio, rawAudio.sampling_rate || 24000);
      post({ type: 'result', id: msg.id, data: { audioBase64: wavBuf.toString('base64'), mimeType: 'audio/wav', voice } });
      return;
    }

    throw new Error('Unsupported offline voice request.');
  } catch (err: unknown) {
    post({ type: 'error', id: (msg as { id: string }).id, message: err instanceof Error ? err.message : String(err) });
  }
}

/** Requests run strictly one after another (ONNX sessions and caches are not re-entrant). */
let queue: Promise<void> = Promise.resolve();

const parentPort = (
  process as unknown as {
    parentPort?: { on: (event: string, listener: (e: { data: WorkerRequest }) => void) => void };
  }
).parentPort;

parentPort?.on('message', (event) => {
  const msg = event?.data;
  if (!msg || typeof msg !== 'object' || typeof msg.id !== 'string') return;
  queue = queue.then(() => handleRequest(msg));
});
