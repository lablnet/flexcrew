import { BrowserWindow, shell, utilityProcess, type UtilityProcess } from 'electron';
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
} from './offlineModelStore.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

interface LiveDownloadState {
  status: OfflineModelDownloadStatus;
  currentFile?: string;
  loadedBytes?: number;
  totalBytes?: number;
  percent?: number;
  error?: string;
  requestId?: string;
}

interface PendingRpc {
  resolve: (data: any) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * Host supervisor for FlexCrew's isolated Electron `utilityProcess` ONNX worker.
 * Handles transparent downloads into `~/.flexcrew/models/voice/`, live progress streaming,
 * cancellation, model deletion, and off-main-thread Whisper STT & Kokoro TTS inference.
 */
class VoiceOnnxManager {
  private worker: UtilityProcess | null = null;
  private pending = new Map<string, PendingRpc>();
  private liveDownloads = new Map<OfflineVoiceModelId, LiveDownloadState>();
  private activeDownloadId: OfflineVoiceModelId | null = null;

  getCacheRootDir(): string {
    return getVoiceModelsCacheDir();
  }

  getModelInstallDir(modelId: OfflineVoiceModelId): string {
    return getOfflineModelInstallDir(modelId);
  }

  private getMarkerPath(modelId: OfflineVoiceModelId): string {
    return getOfflineModelMarkerPath(modelId);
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
      const installedBytes = installed ? directorySizeBytes(installDir) : 0;

      const status: OfflineModelDownloadStatus = live
        ? live.status
        : installed
          ? 'ready'
          : 'not-installed';

      return {
        spec,
        installed,
        installDir,
        installedBytes,
        status,
        currentFile: live?.currentFile,
        loadedBytes: live?.loadedBytes,
        totalBytes: live?.totalBytes,
        percent: live?.percent ?? (installed ? 100 : undefined),
        error: live?.error,
      };
    });

    return { cacheRootDir, models };
  }

  private broadcastSnapshot(): void {
    const snap = this.snapshot();
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) {
        win.webContents.send('voice:offline-model-progress', snap);
      }
    }
  }

  private ensureWorker(): UtilityProcess {
    if (this.worker) return this.worker;

    const workerPath = path.join(__dirname, 'voiceOnnxWorker.js');
    const cacheDir = this.getCacheRootDir();
    fs.mkdirSync(cacheDir, { recursive: true });

    const proc = utilityProcess.fork(workerPath, [], {
      serviceName: 'FlexCrew Voice ONNX Worker',
      env: {
        ...process.env,
        HF_HOME: cacheDir,
        TRANSFORMERS_CACHE: cacheDir,
      },
    });

    proc.on('message', (raw: unknown) => {
      const msg = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
      if (msg.type === 'progress' && msg.modelId) {
        const modelId = msg.modelId as OfflineVoiceModelId;
        this.liveDownloads.set(modelId, {
          status: msg.status ?? 'downloading',
          currentFile: typeof msg.file === 'string' ? msg.file : undefined,
          loadedBytes: typeof msg.loadedBytes === 'number' ? msg.loadedBytes : undefined,
          totalBytes: typeof msg.totalBytes === 'number' ? msg.totalBytes : undefined,
          percent: typeof msg.percent === 'number' ? msg.percent : undefined,
          requestId: typeof msg.id === 'string' ? msg.id : undefined,
        });
        this.broadcastSnapshot();
        return;
      }

      const id = typeof msg.id === 'string' ? msg.id : '';
      const entry = this.pending.get(id);
      if (!entry) return;
      this.pending.delete(id);
      clearTimeout(entry.timer);

      if (msg.type === 'error') {
        entry.reject(new Error(String(msg.message ?? 'Offline voice worker failed.')));
      } else {
        entry.resolve(msg.data);
      }
    });

    proc.on('exit', () => {
      if (this.worker === proc) {
        this.worker = null;
      }
      for (const [id, entry] of this.pending.entries()) {
        clearTimeout(entry.timer);
        entry.reject(new Error('Offline voice worker stopped unexpectedly.'));
        this.pending.delete(id);
      }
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
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      proc.postMessage({ ...payload, id });
    });
  }

  /** Download & verify an offline ONNX model transparently into `~/.flexcrew/models/voice/`. */
  async downloadModel(modelId: OfflineVoiceModelId): Promise<OfflineModelsSnapshot> {
    if (!getOfflineVoiceModelSpec(modelId)) {
      throw new Error(`Unknown offline voice model: ${modelId}`);
    }
    if (this.activeDownloadId && this.activeDownloadId !== modelId) {
      throw new Error('Wait for the current offline model download to finish or cancel it first.');
    }

    this.activeDownloadId = modelId;
    this.liveDownloads.set(modelId, {
      status: 'downloading',
      percent: 0,
    });
    this.broadcastSnapshot();

    try {
      await this.callWorker(
        {
          type: 'download',
          modelId,
          cacheDir: this.getCacheRootDir(),
          markerPath: this.getMarkerPath(modelId),
        },
        10 * 60_000 // Allow up to 10 minutes on slow connections
      );
      this.liveDownloads.delete(modelId);
      this.activeDownloadId = null;
      this.broadcastSnapshot();
      return this.snapshot();
    } catch (err: unknown) {
      const wasCancelled = this.activeDownloadId !== modelId;
      if (this.activeDownloadId === modelId) this.activeDownloadId = null;
      if (wasCancelled) {
        this.liveDownloads.delete(modelId);
      } else {
        this.liveDownloads.set(modelId, {
          status: 'error',
          error: err instanceof Error ? err.message : 'Download failed.',
        });
      }
      this.broadcastSnapshot();
      if (!wasCancelled) throw err;
      return this.snapshot();
    }
  }

  /** Cancel an in-progress download immediately and remove partial files. */
  cancelDownload(modelId: OfflineVoiceModelId): OfflineModelsSnapshot {
    if (this.activeDownloadId === modelId) {
      this.activeDownloadId = null;
      this.killWorker();
      if (!this.isInstalled(modelId)) {
        try {
          fs.rmSync(this.getModelInstallDir(modelId), { recursive: true, force: true });
        } catch {
          /* ignore */
        }
      }
    }
    this.liveDownloads.delete(modelId);
    this.broadcastSnapshot();
    return this.snapshot();
  }

  /** Unload from worker RAM and delete cached model files from disk to reclaim space. */
  async deleteModel(modelId: OfflineVoiceModelId): Promise<OfflineModelsSnapshot> {
    if (!getOfflineVoiceModelSpec(modelId)) {
      throw new Error(`Unknown offline voice model: ${modelId}`);
    }
    if (this.activeDownloadId === modelId) {
      this.cancelDownload(modelId);
    }
    if (this.worker) {
      try {
        await this.callWorker({ type: 'unload', modelId }, 5_000);
      } catch {
        this.killWorker();
      }
    }
    try {
      fs.rmSync(this.getMarkerPath(modelId), { force: true });
      fs.rmSync(this.getModelInstallDir(modelId), { recursive: true, force: true });
    } catch {
      /* ignore cleanup errors */
    }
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
  async transcribe(
    wavBytes: Buffer,
    modelId: 'whisper-tiny' | 'whisper-base',
    language?: string
  ): Promise<string> {
    if (!this.isInstalled(modelId)) {
      throw new Error(`Offline Whisper model (${modelId}) is not downloaded yet.`);
    }
    const res = await this.callWorker<{ text: string }>(
      {
        type: 'transcribe',
        modelId,
        cacheDir: this.getCacheRootDir(),
        wavBase64: wavBytes.toString('base64'),
        language,
      },
      60_000
    );
    return (res?.text ?? '').trim();
  }

  /** Run offline Kokoro-82M ONNX neural speech synthesis inside the isolated utilityProcess worker. */
  async synthesize(
    text: string,
    voice?: string
  ): Promise<{ audioBase64: string; mimeType: string; voice: string }> {
    if (!this.isKokoroInstalled()) {
      throw new Error('Offline Kokoro voice model is not downloaded yet.');
    }
    return this.callWorker<{ audioBase64: string; mimeType: string; voice: string }>(
      {
        type: 'synthesize',
        cacheDir: this.getCacheRootDir(),
        text,
        voice,
      },
      45_000
    );
  }

  private killWorker(): void {
    const proc = this.worker;
    this.worker = null;
    if (proc) {
      try {
        proc.kill();
      } catch {
        /* ignore */
      }
    }
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('Offline voice operation cancelled.'));
      this.pending.delete(id);
    }
  }

  dispose(): void {
    this.activeDownloadId = null;
    this.liveDownloads.clear();
    this.killWorker();
  }
}

export const voiceOnnxManager = new VoiceOnnxManager();
