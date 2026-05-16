import { dataHubDatabaseRuntime } from '../database.js';
import { Worker } from 'node:worker_threads';
import type {
  RunComparisonInput,
  RunComparisonResult,
  ComparisonProgress,
} from '../../../types/datahubComparison.js';

/** Serialize worker jobs to bound CPU/memory and allow repeated page requests to reuse committed SQLite results. */
export class ComparisonWorkerClient {
  private queue: Promise<unknown> = Promise.resolve();
  private pending = 0;
  constructor(
    private readonly workerUrl: URL,
    private readonly timeoutMs = 300000
  ) {}
  /** A queued cancellation never starts a worker; active cancellation is cooperative with a bounded termination fallback. */
  compare(
    databasePath: string,
    input: RunComparisonInput,
    signal: AbortSignal,
    onProgress: (progress: ComparisonProgress) => void = () => {}
  ): Promise<RunComparisonResult> {
    if (signal.aborted) return Promise.reject(new Error('Comparison cancelled.'));
    if (this.pending >= 16)
      return Promise.reject(
        new Error('Too many comparisons are queued. Cancel another comparison and try again.')
      );
    this.pending++;
    const task = this.queue
      .catch(() => {})
      .then(() => {
        if (signal.aborted) throw new Error('Comparison cancelled.');
        return this.execute(databasePath, input, signal, onProgress);
      })
      .finally(() => {
        this.pending--;
      });
    this.queue = task;
    return new Promise((resolve, reject) => {
      const abort = () => reject(new Error('Comparison cancelled.'));
      signal.addEventListener('abort', abort, { once: true });
      task.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }
  /** Start a real isolated thread with only a trusted catalog path, validated input and shared cancellation flag. */
  private execute(
    databasePath: string,
    input: RunComparisonInput,
    signal: AbortSignal,
    onProgress: (progress: ComparisonProgress) => void
  ): Promise<RunComparisonResult> {
    return new Promise((resolve, reject) => {
      const cancellation = new SharedArrayBuffer(4);
      const worker = new Worker(this.workerUrl, {
        workerData: {
          databasePath,
          input,
          cancellation,
          databaseRuntime: dataHubDatabaseRuntime(),
        },
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      });
      let settled = false;
      let kill: ReturnType<typeof setTimeout> | undefined;
      const finish = (error?: Error, result?: RunComparisonResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadline);
        clearTimeout(kill);
        signal.removeEventListener('abort', abort);
        void worker.terminate().then(
          () => {
            if (error) reject(error);
            else resolve(result!);
          },
          (terminationError) => reject(error ?? terminationError)
        );
      };
      const abort = () => {
        Atomics.store(new Int32Array(cancellation), 0, 1);
        kill = setTimeout(() => finish(new Error('Comparison cancelled.')), 2000);
      };
      const deadline = setTimeout(
        () => finish(new Error('Comparison timed out. Choose smaller runs or try again.')),
        this.timeoutMs
      );
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
      worker.on('message', (message) => {
        if (message.type === 'progress') {
          if (!signal.aborted)
            try {
              onProgress(message.progress);
            } catch (error) {
              finish(error instanceof Error ? error : new Error(String(error)));
            }
        } else if (signal.aborted) finish(new Error('Comparison cancelled.'));
        else if (message.type === 'result') finish(undefined, message.result);
        else if (message.type === 'error') finish(new Error(message.message));
      });
      worker.on('error', (error) =>
        finish(error instanceof Error ? error : new Error(String(error)))
      );
      worker.on('exit', (code) => {
        if (!settled) finish(new Error(`Comparison worker stopped before completing (${code}).`));
      });
    });
  }
}
