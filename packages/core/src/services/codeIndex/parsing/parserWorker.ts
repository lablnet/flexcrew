import { Worker } from 'node:worker_threads';
import { languageForPath } from '../catalog/languages.js';
import type { ParsedCode } from '../types.js';
import type { ParseRequest, ParseResponse } from './parseWorker.js';
import { parseWorkerLaunch, type ParseWorkerLaunch } from './workerFile.js';

const PARSE_TIMEOUT_MS = 15_000;
const WORKER_HEAP_MB = 128;

/**
 * The parser could not read this one file: it reported an error, ran out of time or memory. The
 * same file always fails the same way, so the index records it and moves on. Any other failure
 * (the worker cannot start, it dies) says nothing about one file and is thrown as it is.
 */
export class FileParseError extends Error {
  constructor(path: string, readonly reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'FileParseError';
  }
}

/**
 * Parses files in one worker thread, so a slow or huge file never blocks the caller's thread and
 * running out of memory ends only the worker. A reconciliation reuses the worker, so starting it
 * and loading a parser is paid once, not once per file.
 */
/** Minimal environment passed to parser workers so host secrets never leak into untrusted parsing. */
function workerEnvironment(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'NODE_ENV', 'TZ', 'LANG', 'LC_ALL']) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  return env;
}

export class ParserWorker {
  private worker?: Worker;
  private lastId = 0;
  private tail: Promise<unknown> = Promise.resolve();

  /** `launch` is injectable so tests can run a stand-in worker file. */
  constructor(private readonly launch: () => ParseWorkerLaunch = parseWorkerLaunch) {}

  /**
   * Parse one file. Requests are serialized on the worker so an abort or timeout on one file never
   * tears down another in-flight parse. Rejects when the language is not cataloged, the parser
   * fails, the worker dies, the time limit passes or `signal` aborts; every failure but a parser
   * error also stops the worker, and the next call starts a fresh one. A failure that belongs to
   * this file alone is a `FileParseError`.
   */
  parse(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode> {
    const run = this.tail.then(() => this.parseSerial(path, source, signal));
    this.tail = run.catch(() => undefined);
    return run;
  }

  private async parseSerial(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode> {
    signal?.throwIfAborted();
    const language = languageForPath(path);
    if (!language) throw new Error(`Unsupported source language: ${path}`);
    const worker = this.worker ??= this.start();
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error?: unknown, value?: ParsedCode, keepWorker = false) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.removeListener('message', message);
        worker.removeListener('error', failure);
        worker.removeListener('exit', exited);
        if (error && !keepWorker) this.close();
        if (error) reject(error); else resolve(value!);
      };
      const abort = () => finish(signal?.reason ?? new Error('Indexing cancelled'));
      const timer = setTimeout(() => finish(new FileParseError(path, 'the parser timed out')), PARSE_TIMEOUT_MS);
      const message = (response: ParseResponse) => {
        // A reply to an earlier request that was given up on must not answer this one.
        if (response.id !== id) return;
        if ('error' in response) finish(new FileParseError(path, response.error), undefined, true);
        else finish(undefined, response.value);
      };
      const failure = (error: Error & { code?: string }) => finish(error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? new FileParseError(path, 'the parser ran out of memory') : error);
      const exited = (code: number) => finish(new Error(`Parser exited (${code})`));
      worker.on('message', message);
      worker.once('error', failure);
      worker.once('exit', exited);
      signal?.addEventListener('abort', abort, { once: true });
      const request: ParseRequest = { id, path, source, language: language.id, parser: language.parser };
      try {
        worker.postMessage(request);
      } catch (error) {
        finish(error);
      }
    });
  }

  close(): void {
    if (this.worker) void this.worker.terminate();
    this.worker = undefined;
  }

  private start(): Worker {
    const { file, sourceLoader } = this.launch();
    const options = { execArgv: [], env: workerEnvironment(), resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB } };
    const worker = this.create(file, sourceLoader, options);
    // If a kept-warm worker dies while idle, drop the dead handle immediately so the next parse starts fresh.
    worker.once('exit', () => { if (this.worker === worker) this.worker = undefined; });
    // A parser that is kept warm between runs must never keep the process alive on its own.
    worker.unref();
    return worker;
  }

  private create(file: URL, sourceLoader: URL | undefined, options: { execArgv: string[]; env: Record<string, string>; resourceLimits: { maxOldGenerationSizeMb: number } }): Worker {
    if (!sourceLoader) return new Worker(file, options);
    // Registering the loader from inside the worker works on every Node version we run on; passing
    // it as a Node option does not reach the worker under Electron's Node.
    const bootstrap = `import(${JSON.stringify(sourceLoader.href)}).then(loader => { loader.register(); return import(${JSON.stringify(file.href)}); });`;
    return new Worker(bootstrap, { ...options, eval: true });
  }
}

/** Parse a single file in a worker of its own. For one-off use; indexing reuses a `ParserWorker`. */
export async function parseInWorker(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode> {
  const parser = new ParserWorker();
  try { return await parser.parse(path, source, signal); }
  finally { parser.close(); }
}
