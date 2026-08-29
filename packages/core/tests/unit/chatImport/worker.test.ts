import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseExportInWorker } from '../../../src/services/chatImport/parseClient.js';
import { parseExportFile } from '../../../src/services/chatImport/parseWorker.js';
import { claudeTextConversation } from './fixtures.js';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));
function tempDir() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-import-worker-'));
  dirs.push(dir);
  return dir;
}

/** A stand-in worker script, so the client is tested against a real thread without a build step. */
function fakeWorker(body: string): string {
  const file = path.join(tempDir(), 'worker.mjs');
  fs.writeFileSync(file, `import { parentPort, workerData } from 'node:worker_threads';\n${body}`);
  return file;
}

describe('parseExportFile', () => {
  it('reads and parses an export file from disk', async () => {
    const file = path.join(tempDir(), 'conversations.json');
    fs.writeFileSync(file, JSON.stringify([claudeTextConversation]));
    const parsed = await parseExportFile(file, 'conversations.json');
    expect(parsed).toMatchObject({ source: 'claude', conversations: [{ sourceId: 'c-1' }] });
  });
});

describe('parseExportInWorker', () => {
  it('returns the parsed export from the worker thread', async () => {
    const worker = fakeWorker(`parentPort.postMessage({ type: 'result', parsed: { source: 'claude', conversations: [], emptyConversations: 0, notes: [workerData.fileName] } });`);
    await expect(parseExportInWorker(worker, '/x', 'export.zip')).resolves.toMatchObject({ notes: ['export.zip'] });
  });

  it('passes on the worker readable error', async () => {
    const worker = fakeWorker(`parentPort.postMessage({ type: 'error', message: 'No conversations were found in this zip.' });`);
    await expect(parseExportInWorker(worker, '/x', 'a.zip')).rejects.toThrow('No conversations were found in this zip.');
  });

  it('explains a worker that dies instead of crashing the caller', async () => {
    const worker = fakeWorker(`process.exit(3);`);
    await expect(parseExportInWorker(worker, '/x', 'a.zip')).rejects.toThrow(/too large to import/);
  });

  it('stops a worker that takes too long', async () => {
    const worker = fakeWorker(`setInterval(() => {}, 1000);`);
    await expect(parseExportInWorker(worker, '/x', 'a.zip', { timeoutMs: 200 })).rejects.toThrow(/took too long/);
  });
});
