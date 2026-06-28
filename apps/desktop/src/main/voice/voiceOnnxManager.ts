import { net, shell, utilityProcess, type UtilityProcess } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import {
  OFFLINE_VOICE_MODELS,
  getOfflineVoiceModelSpec,
  type OfflineModelDownloadStatus,
  type OfflineModelsSnapshot,
  type OfflineVoiceModelId,
  type OfflineVoiceModelState,
} from '@flexcrew/core/services/voice/offlineModels.js';
import {
  directorySizeBytes,
  getInstalledWhisperModel,
  getOfflineModelInstallDir,
  getOfflineModelMarkerPath,
  getVoiceModelsCacheDir,
  isKokoroModelInstalled,
  isOfflineModelInstalled,
  writeInstalledMarker,
} from './offlineModelStore.js';
import { downloadAndVerifyModel } from './offlineModelDownloader.js';
import { invalidateLocalSpeechDetection } from './localSttService.js';
import { voiceWorkerEnvironment } from './voiceWorkerEnv.js';
import { getPrimaryWebContents } from '../windowRegistry.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

/** Whole-download ceiling for slow connections. */
const DOWNLOAD_TIMEOUT_MS = 20 * 60_000;

interface LiveDownloadState {
  status: OfflineModelDownloadStatus;
  currentFile?: string;
  loadedBytes?: number;
  totalBytes?: number;
  percent?: number;
  error?: string;
}

interface PendingRpc {
  resolve: (data: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Host supervisor for offline voice models.
 *
 * - Downloads run in the host (`offlineModelDownloader`): pinned revision, per-file SHA-256/size
 *   verification, atomic install + marker. Cancelling aborts only that download.
 * - Inference (Whisper STT, Kokoro TTS) runs in an isolated `utilityProcess` with an allowlisted
 *   environment; it loads verified files from disk only and processes one request at a time.
 *   A request that times out kills the worker so it cannot keep running in the background.
 */
class VoiceOnnxManager {
  private worker: UtilityProcess | null = null;
  private pending = new Map<string, PendingRpc>();
  private liveDownloads = new Map<OfflineVoiceModelId, LiveDownloadState>();
  private activeDownload: { modelId: OfflineVoiceModelId; controller: AbortController } | null = null;

  getCacheRootDir(): string {
    return getVoiceModelsCacheDir();
  }

  getModelInstallDir(modelId: OfflineVoiceModelId): string {
    return getOfflineModelInstallDir(modelId);
  }

  isInstalled(modelId: OfflineVoiceModelId): boolean {
    return isOfflineModelInstalled(modelId);
  }

  getInstalledWhisperModel(preferred?: 'whisper-tiny' | 'whisper-base'): 'whisper-tiny' | 'whisper-base' | null {
    return getInstalledWhisperModel(preferred);
  }

  isKokoroInstalled(): boolean {
    return isKokoroModelInstalled();
  }

  snapshot(): OfflineModelsSnapshot {
    const cacheRootDir = this.getCacheRootDir();
    const models: OfflineVoiceModelState[] = OFFLINE_VOICE_MODELS.map((spec) => {
      const installDir = this.getModelInstallDir(spec.id);
      const installed = this.isInstalled(spec.id);
      const live = this.liveDownloads.get(spec.id);
      return {
        spec,
        installed,
        installDir,
        installedBytes: installed ? directorySizeBytes(installDir) : 0,
        status: live ? live.status : installed ? 'ready' : 'not-installed',
        currentFile: live?.currentFile,
        loadedBytes: live?.loadedBytes,
        totalBytes: live?.totalBytes,
        percent: live?.percent ?? (installed ? 100 : undefined),
        error: live?.error,
      };
    });
    return { cacheRootDir, models };
  }

  /** Progress goes to the app window only (Settings shows it). */
  private broadcastSnapshot(): void {
    getPrimaryWebContents()?.send('voice:offline-model-progress', this.snapshot());
  }

  private ensureWorker(): UtilityProcess {
    if (this.worker) return this.worker;

    const cacheDir = this.getCacheRootDir();
    fs.mkdirSync(cacheDir, { recursive: true });
    const proc = utilityProcess.fork(path.join(__dirname, 'voiceOnnxWorker.js'), [], {
      serviceName: 'FlexCrew Voice ONNX Worker',
      // Never `process.env`: the worker must not see API keys or tokens.
      env: voiceWorkerEnvironment(process.env, cacheDir),
    });

    proc.on('message', (raw: unknown) => {
      const msg = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
      const id = typeof msg.id === 'string' ? msg.id : '';
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      clearTimeout(entry.timer);
      if (msg.type === 'error') entry.reject(new Error(String(msg.message ?? 'Offline voice worker failed.')));
      else entry.resolve(msg.data);
    });

    proc.on('exit', () => {
      if (this.worker === proc) this.worker = null;
      this.rejectPending('Offline voice worker stopped unexpectedly.');
    });

    this.worker = proc;
    return proc;
  }

  private callWorker<T>(payload: Record<string, unknown>, timeoutMs: number): Promise<T> {
    const proc = this.ensureWorker();
    const id = randomUUID();
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Offline voice operation timed out.'));
        // Stop the stuck work instead of letting it finish unobserved.
        this.killWorker('Offline voice worker restarted after a timeout.');
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      proc.postMessage({ ...payload, id });
    });
  }

  /** Download & verify an offline ONNX model into `~/.flexcrew/models/voice/`. */
  async downloadModel(modelId: OfflineVoiceModelId): Promise<OfflineModelsSnapshot> {
    const spec = getOfflineVoiceModelSpec(modelId);
    if (!spec) throw new Error(`Unknown offline voice model: ${modelId}`);
    if (this.activeDownload) {
      if (this.activeDownload.modelId === modelId) return this.snapshot();
      throw new Error('Wait for the current offline model download to finish or cancel it first.');
    }

    const controller = new AbortController();
    const download = { modelId, controller };
    this.activeDownload = download;
    this.liveDownloads.set(modelId, { status: 'downloading', percent: 0, totalBytes: spec.estimatedBytes });
    this.broadcastSnapshot();

    let lastEmit = 0;
    try {
      // The worker may hold the previous files open; unload before replacing them.
      if (this.worker) await this.callWorker({ type: 'unload', modelId }, 5_000).catch(() => undefined);
      await downloadAndVerifyModel(spec, {
        cacheRoot: this.getCacheRootDir(),
        installDir: this.getModelInstallDir(modelId),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]),
        fetchImpl: (url, init) => net.fetch(url, init),
        onProgress: (progress) => {
          const now = Date.now();
          if (now - lastEmit < 120) return;
          lastEmit = now;
          this.liveDownloads.set(modelId, {
            status: 'downloading',
            currentFile: progress.file,
            loadedBytes: progress.loadedBytes,
            totalBytes: progress.totalBytes,
            percent: progress.percent,
          });
          this.broadcastSnapshot();
        },
      });
      if (controller.signal.aborted) throw new Error('Download cancelled.');
      writeInstalledMarker(spec);
      this.liveDownloads.delete(modelId);
      return this.snapshot();
    } catch (err: unknown) {
      if (controller.signal.aborted) {
        this.liveDownloads.delete(modelId);
        return this.snapshot();
      }
      // Never leave a marker pointing at files that failed verification.
      fs.rmSync(getOfflineModelMarkerPath(modelId), { force: true });
      this.liveDownloads.set(modelId, {
        status: 'error',
        error: err instanceof Error ? err.message : 'Download failed.',
      });
      throw err;
    } finally {
      if (this.activeDownload === download) this.activeDownload = null;
      invalidateLocalSpeechDetection();
      this.broadcastSnapshot();
    }
  }

  /** Cancel an in-progress download; in-flight transcription/synthesis is not affected. */
  cancelDownload(modelId: OfflineVoiceModelId): OfflineModelsSnapshot {
    if (this.activeDownload?.modelId === modelId) {
      // The downloader removes its staging directory; the previous install (if any) is untouched.
      this.activeDownload.controller.abort();
    }
    this.liveDownloads.delete(modelId);
    this.broadcastSnapshot();
    return this.snapshot();
  }

  /** Unload from worker RAM and delete cached model files from disk to reclaim space. */
  async deleteModel(modelId: OfflineVoiceModelId): Promise<OfflineModelsSnapshot> {
    if (!getOfflineVoiceModelSpec(modelId)) throw new Error(`Unknown offline voice model: ${modelId}`);
    if (this.activeDownload?.modelId === modelId) this.cancelDownload(modelId);
    if (this.worker) {
      try {
        await this.callWorker({ type: 'unload', modelId }, 5_000);
      } catch {
        this.killWorker('Offline voice worker restarted.');
      }
    }
    try {
      fs.rmSync(getOfflineModelMarkerPath(modelId), { force: true });
      fs.rmSync(this.getModelInstallDir(modelId), { recursive: true, force: true });
    } catch {
      /* ignore cleanup errors */
    }
    invalidateLocalSpeechDetection();
    this.liveDownloads.delete(modelId);
    this.broadcastSnapshot();
    return this.snapshot();
  }

  /** Open `~/.flexcrew/models/voice/` in Finder / Explorer so the user can inspect downloaded files. */
  async openModelsFolder(): Promise<string> {
    const dir = this.getCacheRootDir();
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return dir;
  }

  /** Run offline Whisper ONNX transcription inside the isolated utilityProcess worker. */
  async transcribe(wavBytes: Buffer, modelId: 'whisper-tiny' | 'whisper-base', language?: string): Promise<string> {
    if (!this.isInstalled(modelId)) throw new Error(`Offline Whisper model (${modelId}) is not downloaded yet.`);
    const res = await this.callWorker<{ text: string }>(
      { type: 'transcribe', modelId, wavBase64: wavBytes.toString('base64'), language },
      60_000
    );
    return (res?.text ?? '').trim();
  }

  /** Run offline Kokoro-82M ONNX neural speech synthesis inside the isolated utilityProcess worker. */
  async synthesize(text: string, voice?: string, speed = 1): Promise<{ audioBase64: string; mimeType: string; voice: string }> {
    if (!this.isKokoroInstalled()) throw new Error('Offline Kokoro voice model is not downloaded yet.');
    return this.callWorker<{ audioBase64: string; mimeType: string; voice: string }>(
      { type: 'synthesize', text, voice, speed },
      45_000
    );
  }

  private rejectPending(reason: string): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error(reason));
      this.pending.delete(id);
    }
  }

  private killWorker(reason: string): void {
    const proc = this.worker;
    this.worker = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        /* ignore */
      }
    }
    this.rejectPending(reason);
  }

  dispose(): void {
    this.activeDownload?.controller.abort();
    this.activeDownload = null;
    this.liveDownloads.clear();
    this.killWorker('Offline voice operation cancelled.');
  }
}

export const voiceOnnxManager = new VoiceOnnxManager();
