import { Worker } from 'node:worker_threads';
import type { ParsedChatExport } from '../../types/chatImport.js';
import type { ParseWorkerMessage } from './parseWorker.js';

export interface ParseInWorkerOptions {
  /** Give up (and stop the worker) after this long. */
  timeoutMs?: number;
  /** Heap limit for the worker. Running out ends only the worker, never the app. */
  maxMemoryMb?: number;
}

const TOO_LARGE = 'This export is too large to import on this computer. Extract conversations.json from the zip and import that file, or export a shorter date range.';

/**
 * Parse an export in a separate thread, so the app stays responsive and a very large export
 * cannot exhaust the app's own memory. `workerFile` is the built worker entry that calls
 * `runChatImportParseWorker()`.
 */
export function parseExportInWorker(workerFile: URL | string, filePath: string, fileName: string, options: ParseInWorkerOptions = {}): Promise<ParsedChatExport> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(workerFile, {
      workerData: { filePath, fileName },
      resourceLimits: { maxOldGenerationSizeMb: options.maxMemoryMb ?? 3072 },
    });
    let settled = false;
    const finish = (outcome: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      outcome();
      void worker.terminate();
    };
    const timer = setTimeout(() => finish(() => reject(new Error('Reading the export took too long. Try a smaller export.'))), options.timeoutMs ?? 10 * 60_000);
    worker.on('message', (message: ParseWorkerMessage) => {
      if (message?.type === 'result') finish(() => resolve(message.parsed));
      else if (message?.type === 'error') finish(() => reject(new Error(message.message)));
    });
    worker.on('error', (error: Error & { code?: string }) =>
      finish(() => reject(new Error(error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? TOO_LARGE : 'The export could not be read. Download it again and retry.'))));
    worker.on('exit', (code) => finish(() => reject(new Error(code === 0 ? 'The export could not be read.' : TOO_LARGE))));
  });
}
