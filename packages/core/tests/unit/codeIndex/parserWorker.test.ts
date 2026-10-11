import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { FileParseError, ParserWorker } from '../../../src/services/codeIndex/parsing/parserWorker.js';
import { createSourceParser } from '../../../src/services/codeIndex/parsing/parseWorker.js';
import { configureCodeIndexParseWorker, parseWorkerLaunch } from '../../../src/services/codeIndex/parsing/workerFile.js';

const dirs: string[] = [];
const workers: ParserWorker[] = [];
afterEach(() => {
  configureCodeIndexParseWorker(undefined);
  workers.splice(0).forEach(worker => worker.close());
  dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true }));
});

/** A stand-in worker script, so the client is tested against a real thread it does not control. */
function standIn(body: string): ParserWorker {
  const dir = mkdtempSync(join(tmpdir(), 'flexcrew-parse-worker-')); dirs.push(dir);
  const file = join(dir, 'worker.mjs');
  writeFileSync(file, `import { parentPort } from 'node:worker_threads';\n${body}`);
  const worker = new ParserWorker(() => ({ file: pathToFileURL(file) }));
  workers.push(worker);
  return worker;
}
const empty = { symbols: [], imports: [] };

describe('parse worker file', () => {
  it('runs the source entry through a loader when core is not built', () => {
    const launch = parseWorkerLaunch();
    expect(launch.file.pathname).toMatch(/parseWorkerEntry\.(ts|js)$/);
    expect(launch.sourceLoader !== undefined).toBe(launch.file.pathname.endsWith('.ts'));
  });

  it('prefers the entry a bundling host configured', () => {
    const file = new URL('file:///app/out/main/codeIndexWorker.js');
    configureCodeIndexParseWorker(file);
    expect(parseWorkerLaunch()).toEqual({ file });
  });
});

describe('parse requests', () => {
  it('routes each language to the parser it is cataloged under', async () => {
    const parse = createSourceParser();
    expect((await parse({ path: 'a.ts', source: 'export function load() {}', language: 'typescript', parser: 'typescript' })).symbols[0]?.name).toBe('load');
    expect((await parse({ path: 'a.py', source: 'def load():\n    return 1', language: 'python', parser: 'tree-sitter' })).symbols[0]).toMatchObject({ name: 'load', parser: 'tree-sitter' });
    expect((await parse({ path: 'a.swift', source: 'func load() -> Int { return 1 }', language: 'swift', parser: 'structural' })).symbols[0]).toMatchObject({ name: 'load', parser: 'structural' });
  });
});

describe('ParserWorker', () => {
  it('reuses one thread across files and matches replies by id', async () => {
    const worker = standIn(`let started = 0;
      parentPort.on('message', request => { started++; parentPort.postMessage({ id: request.id, value: { symbols: [], imports: [request.path + ':' + started] } }); });`);
    expect((await worker.parse('a.ts', '')).imports).toEqual(['a.ts:1']);
    expect((await worker.parse('b.py', '')).imports).toEqual(['b.py:2']);
  });

  it('ignores a reply that belongs to another request', async () => {
    const worker = standIn(`parentPort.on('message', request => {
      parentPort.postMessage({ id: request.id - 1, value: { symbols: [], imports: ['stale'] } });
      parentPort.postMessage({ id: request.id, value: { symbols: [], imports: ['current'] } });
    });`);
    expect((await worker.parse('a.ts', '')).imports).toEqual(['current']);
  });

  it('reports a parser error and keeps the thread for the next file', async () => {
    const worker = standIn(`let threads = 0;
      parentPort.on('message', request => parentPort.postMessage(request.path === 'bad.ts'
        ? { id: request.id, error: 'Unexpected token' }
        : { id: request.id, value: { symbols: [], imports: [String(++threads)] } }));`);
    expect((await worker.parse('a.ts', '')).imports).toEqual(['1']);
    await expect(worker.parse('bad.ts', '')).rejects.toThrow('Unexpected token');
    // A fresh thread would count from one again.
    expect((await worker.parse('b.ts', '')).imports).toEqual(['2']);
  });

  it('names a failure of one file, and only that kind, a FileParseError', async () => {
    const worker = standIn(`parentPort.on('message', request => {
      if (request.path === 'crash.ts') process.exit(3);
      parentPort.postMessage({ id: request.id, error: 'Unexpected token' });
    });`);
    const parseError = await worker.parse('bad.ts', '').catch(error => error);
    expect(parseError).toBeInstanceOf(FileParseError);
    expect(parseError).toMatchObject({ reason: 'Unexpected token', message: 'bad.ts: Unexpected token' });
    // A worker that dies says nothing about the file it was given.
    expect(await worker.parse('crash.ts', '').catch(error => error)).not.toBeInstanceOf(FileParseError);
  });

  it('starts a fresh thread after the worker dies', async () => {
    const worker = standIn(`parentPort.on('message', request => {
      if (request.path === 'crash.ts') process.exit(3);
      parentPort.postMessage({ id: request.id, value: ${JSON.stringify(empty)} });
    });`);
    await expect(worker.parse('crash.ts', '')).rejects.toThrow('Parser exited (3)');
    await expect(worker.parse('a.ts', '')).resolves.toEqual(empty);
  });

  it('stops waiting when the caller cancels', async () => {
    const worker = standIn(`parentPort.on('message', () => {});`);
    const controller = new AbortController();
    const pending = worker.parse('a.ts', '', controller.signal);
    controller.abort(new Error('stopped'));
    await expect(pending).rejects.toThrow('stopped');
  });

  it('refuses a file whose language is not cataloged before starting a thread', async () => {
    const worker = new ParserWorker(() => { throw new Error('must not start'); });
    await expect(worker.parse('notes.unknown', '')).rejects.toThrow('Unsupported source language');
  });
});
