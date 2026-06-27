import * as fs from 'node:fs';
import * as path from 'node:path';
import { env, pipeline } from '@huggingface/transformers';
import { KokoroTTS } from 'kokoro-js';
import {
  getOfflineVoiceModelSpec,
  mapVoicePresetToKokoro,
  type OfflineVoiceModelId,
} from '@flexcrew/core/services/voice/offlineModels.js';
import { decodeWavToMono16k, encodeFloat32ToWav } from './wavCodec.js';

interface WorkerDownloadMsg {
  id: string;
  type: 'download';
  modelId: OfflineVoiceModelId;
  cacheDir: string;
  markerPath: string;
}

interface WorkerTranscribeMsg {
  id: string;
  type: 'transcribe';
  modelId: 'whisper-tiny' | 'whisper-base';
  cacheDir: string;
  wavBase64: string;
  language?: string;
}

interface WorkerSynthesizeMsg {
  id: string;
  type: 'synthesize';
  cacheDir: string;
  text: string;
  voice?: string;
}

interface WorkerUnloadMsg {
  id: string;
  type: 'unload';
  modelId?: OfflineVoiceModelId;
}

type WorkerRequest = WorkerDownloadMsg | WorkerTranscribeMsg | WorkerSynthesizeMsg | WorkerUnloadMsg;

type AsrPipeline = (
  audio: Float32Array,
  options?: Record<string, unknown>
) => Promise<{ text?: string } | Array<{ text?: string }>>;

const asrCache = new Map<string, AsrPipeline>();
let kokoroInstance: KokoroTTS | null = null;
let configuredCacheDir = '';

function post(payload: Record<string, unknown>): void {
  const port = (process as unknown as { parentPort?: { postMessage: (msg: unknown) => void } }).parentPort;
  if (port) {
    port.postMessage(payload);
  }
}

function configureCache(cacheDir: string, allowRemote: boolean): void {
  fs.mkdirSync(cacheDir, { recursive: true });
  env.cacheDir = cacheDir;
  env.allowLocalModels = true;
  env.allowRemoteModels = allowRemote;
  configuredCacheDir = cacheDir;
}

function createProgressForwarder(requestId: string, modelId: OfflineVoiceModelId) {
  const fileTotals = new Map<string, { loaded: number; total: number }>();
  let lastEmitAt = 0;

  return (info: Record<string, unknown>) => {
    const status = String(info.status ?? '');
    const file = typeof info.file === 'string' ? info.file : undefined;
    const loaded = typeof info.loaded === 'number' ? info.loaded : undefined;
    const total = typeof info.total === 'number' ? info.total : undefined;

    if (file && loaded !== undefined && total !== undefined && total > 0) {
      fileTotals.set(file, { loaded, total });
    } else if (file && status === 'done') {
      const prev = fileTotals.get(file);
      if (prev) fileTotals.set(file, { loaded: prev.total, total: prev.total });
    }

    const now = Date.now();
    if (status === 'progress' && now - lastEmitAt < 120) return;
    lastEmitAt = now;

    let aggLoaded = 0;
    let aggTotal = 0;
    for (const entry of fileTotals.values()) {
      aggLoaded += entry.loaded;
      aggTotal += entry.total;
    }

    const percent =
      aggTotal > 0
        ? Math.min(99, Math.max(0, Math.round((aggLoaded / aggTotal) * 100)))
        : typeof info.progress === 'number'
          ? Math.min(99, Math.max(0, Math.round(info.progress)))
          : undefined;

    post({
      type: 'progress',
      id: requestId,
      modelId,
      status: status === 'ready' ? 'loading' : 'downloading',
      file,
      loadedBytes: aggLoaded > 0 ? aggLoaded : loaded,
      totalBytes: aggTotal > 0 ? aggTotal : total,
      percent,
    });
  };
}

async function ensureAsrPipeline(
  modelId: 'whisper-tiny' | 'whisper-base',
  cacheDir: string,
  allowRemote: boolean,
  onProgress?: (info: Record<string, unknown>) => void
): Promise<AsrPipeline> {
  if (configuredCacheDir !== cacheDir) {
    asrCache.clear();
  }
  configureCache(cacheDir, allowRemote);

  const cached = asrCache.get(modelId);
  if (cached) return cached;

  const spec = getOfflineVoiceModelSpec(modelId);
  if (!spec) throw new Error(`Unknown offline speech model: ${modelId}`);

  const loaded = (await pipeline('automatic-speech-recognition', spec.repoId, {
    dtype: spec.dtype,
    device: 'cpu',
    ...(onProgress ? { progress_callback: onProgress as never } : {}),
  })) as unknown as AsrPipeline;

  asrCache.set(modelId, loaded);
  return loaded;
}

async function ensureKokoro(
  cacheDir: string,
  allowRemote: boolean,
  onProgress?: (info: Record<string, unknown>) => void
): Promise<KokoroTTS> {
  if (configuredCacheDir !== cacheDir) {
    kokoroInstance = null;
  }
  configureCache(cacheDir, allowRemote);

  if (kokoroInstance) return kokoroInstance;
  const spec = getOfflineVoiceModelSpec('kokoro-tts')!;
  kokoroInstance = await KokoroTTS.from_pretrained(spec.repoId, {
    dtype: spec.dtype,
    device: 'cpu',
    ...(onProgress ? { progress_callback: onProgress as never } : {}),
  });
  return kokoroInstance;
}

async function handleRequest(msg: WorkerRequest): Promise<void> {
  try {
    if (msg.type === 'unload') {
      if (!msg.modelId || msg.modelId === 'kokoro-tts') {
        kokoroInstance = null;
      }
      if (!msg.modelId) {
        asrCache.clear();
      } else if (msg.modelId !== 'kokoro-tts') {
        asrCache.delete(msg.modelId);
      }
      post({ type: 'result', id: msg.id, data: { ok: true } });
      return;
    }

    if (msg.type === 'download') {
      const spec = getOfflineVoiceModelSpec(msg.modelId);
      if (!spec) throw new Error(`Unknown offline model: ${msg.modelId}`);

      const progress = createProgressForwarder(msg.id, msg.modelId);
      if (msg.modelId === 'kokoro-tts') {
        await ensureKokoro(msg.cacheDir, true, progress);
      } else {
        await ensureAsrPipeline(msg.modelId, msg.cacheDir, true, progress);
      }

      fs.mkdirSync(path.dirname(msg.markerPath), { recursive: true });
      fs.writeFileSync(
        msg.markerPath,
        JSON.stringify(
          {
            id: spec.id,
            repoId: spec.repoId,
            sourceUrl: spec.sourceUrl,
            installedAt: new Date().toISOString(),
          },
          null,
          2
        ),
        'utf8'
      );

      post({
        type: 'progress',
        id: msg.id,
        modelId: msg.modelId,
        status: 'ready',
        percent: 100,
      });
      post({ type: 'result', id: msg.id, data: { installed: true } });
      return;
    }

    if (msg.type === 'transcribe') {
      const wavBytes = Buffer.from(msg.wavBase64, 'base64');
      const { samples } = decodeWavToMono16k(wavBytes);
      if (samples.length < 1600) {
        post({ type: 'result', id: msg.id, data: { text: '' } });
        return;
      }

      const asr = await ensureAsrPipeline(msg.modelId, msg.cacheDir, false);
      const opts: Record<string, unknown> = { task: 'transcribe' };
      if (msg.language?.trim() && msg.language !== 'auto') {
        opts.language = msg.language.trim().split('-')[0];
      }
      const output = await asr(samples, opts);
      const text = Array.isArray(output)
        ? output.map((item) => item?.text ?? '').join(' ').trim()
        : String(output?.text ?? '').trim();

      post({ type: 'result', id: msg.id, data: { text } });
      return;
    }

    if (msg.type === 'synthesize') {
      const tts = await ensureKokoro(msg.cacheDir, false);
      const voice = mapVoicePresetToKokoro(msg.voice);
      const rawAudio = await tts.generate(msg.text, { voice: voice as never });
      const wavBuf = encodeFloat32ToWav(rawAudio.audio, rawAudio.sampling_rate || 24000);
      post({
        type: 'result',
        id: msg.id,
        data: {
          audioBase64: wavBuf.toString('base64'),
          mimeType: 'audio/wav',
          voice,
        },
      });
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    post({ type: 'error', id: msg.id, message });
  }
}

const parentPort = (
  process as unknown as {
    parentPort?: {
      on: (event: string, listener: (e: { data: WorkerRequest }) => void) => void;
    };
  }
).parentPort;

if (parentPort) {
  parentPort.on('message', (event) => {
    const msg = event?.data;
    if (!msg || typeof msg !== 'object' || !msg.id) return;
    void handleRequest(msg);
  });
}
