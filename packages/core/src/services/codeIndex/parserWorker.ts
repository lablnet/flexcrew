import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import { parseCode } from './parser.js';
import type { ParsedCode } from './types.js';
import { languageForPath } from './languages.js';
import { tokenizeSource } from './structuralLexer.js';
import { parseStructuralCode } from './structuralParser.js';

/** A reconciliation reuses one worker so loading the parser is paid once, not once per file. */
export class ParserWorker {
  private worker?: Worker;
  async parse(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode> {
    signal?.throwIfAborted();
    const language = languageForPath(path);
    if (!language) throw new Error(`Unsupported source language: ${path}`);
    const require = createRequire(import.meta.url);
    // Inline entry survives Electron bundling; TypeScript is resolved from the installed dependency.
    const worker = this.worker ??= new Worker(`
      const { parentPort, workerData } = require('node:worker_threads');
      const ts = require(workerData.typescript);
      // Development transpilers may preserve local helper names with this identity wrapper.
      const __name = (value) => value;
      const tokenize = (${tokenizeSource.toString()});
      const structural = (${parseStructuralCode.toString()});
      parentPort.on('message', ({ path, source, language, parser }) => {
        try { parentPort.postMessage({ value: parser === 'typescript' ? (${parseCode.toString()})(ts, path, source) : structural(tokenize, language, path, source) }); }
        catch (error) { parentPort.postMessage({ error: String(error) }); }
      });
    `, { eval: true, execArgv: [], workerData: { typescript: require.resolve('typescript') }, resourceLimits: { maxOldGenerationSizeMb: 128 } });
    return new Promise((resolve, reject) => {
      const abort = () => finish(signal?.reason ?? new Error('Indexing cancelled'));
      const timer = setTimeout(() => finish(new Error(`Parser timed out: ${path}`)), 15_000);
      const finish = (error?: unknown, value?: ParsedCode) => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
        worker.removeListener('message', message);
        worker.removeListener('error', failure);
        worker.removeListener('exit', exited);
        if (error) this.close();
        if (error) reject(error); else resolve(value!);
      };
      const message = (result: { error?: string; value: ParsedCode }) => finish(result.error ? new Error(result.error) : undefined, result.value);
      const failure = (error: Error) => finish(error);
      const exited = (code: number) => finish(new Error(`Parser exited (${code})`));
      worker.once('message', message);
      worker.once('error', failure);
      worker.once('exit', exited);
      signal?.addEventListener('abort', abort, { once: true });
      if (signal?.aborted) abort();
      else worker.postMessage({ path, source, language: language.id, parser: language.parser });
    });
  }

  close(): void {
    if (this.worker) void this.worker.terminate();
    this.worker = undefined;
  }
}

export async function parseInWorker(path: string, source: string, signal?: AbortSignal): Promise<ParsedCode> {
  const parser = new ParserWorker();
  try { return await parser.parse(path, source, signal); }
  finally { parser.close(); }
}
