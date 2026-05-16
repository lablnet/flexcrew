import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { DatasetStore } from '../../../src/services/datahub/datasetStore.js';
import { openDataHubDatabase } from '../../../src/services/datahub/database.js';
import { ComparisonWorkerClient } from '../../../src/services/datahub/comparison/workerClient.js';
import { computeComparison } from '../../../src/services/datahub/comparison/compute.js';
import { RunComparisonSchema } from '../../../src/services/datahub/comparison/cache.js';
import { pruneComparisons } from '../../../src/services/datahub/comparison/cache.js';
let bundleDir: string, workerUrl: URL, dir: string, store: DatasetStore;
let client: ComparisonWorkerClient;
const input = { datasetId: 'ds', beforeRunId: 'before', afterRunId: 'after', keyField: 'id' };
beforeAll(async () => {
  bundleDir = mkdtempSync(join(tmpdir(), 'comparison-worker-build-'));
  const require = createRequire(import.meta.url);
  const viteRequire = createRequire(createRequire(require.resolve('vitest')).resolve('vite'));
  const esbuild = await import(viteRequire.resolve('esbuild'));
  const entry = join(bundleDir, 'entry.ts');
  writeFileSync(
    entry,
    `import {runComparisonWorker} from ${JSON.stringify(fileURLToPath(new URL('../../../src/services/datahub/comparison/worker.ts', import.meta.url)))};runComparisonWorker();`
  );
  await esbuild.build({
    entryPoints: [entry],
    outfile: join(bundleDir, 'worker.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    external: ['better-sqlite3'],
  });
  workerUrl = pathToFileURL(join(bundleDir, 'worker.mjs'));
});
afterAll(() => rmSync(bundleDir, { recursive: true, force: true }));
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'comparison-worker-'));
  store = new DatasetStore(join(dir, 'db.sqlite'));
  store.saveDataset({
    id: 'ds',
    name: 'Rows',
    schema: { id: 'number' },
    createdAt: '',
    updatedAt: '',
  });
  client = new ComparisonWorkerClient(workerUrl);
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
/** Seed batches without sending source records across the worker boundary. */
function seed(id: string, count: number, changed = false) {
  store.saveRun({ id, datasetId: 'ds', status: 'completed', rowCount: count, createdAt: '' });
  store.saveItems(
    Array.from({ length: count }, (_, n) => ({
      id: id + n,
      datasetId: 'ds',
      runId: id,
      data: { id: n, value: changed ? 'new' : 'old' },
      createdAt: '',
    }))
  );
}
/** Use a separate observer connection to verify committed cache state. */
function inspect<T>(operation: (db: ReturnType<typeof openDataHubDatabase>) => T): T {
  const db = openDataHubDatabase(store.databasePath);
  try {
    return operation(db);
  } finally {
    db.close();
  }
}
it('computes in a real worker, reports progress, pages the disk cache and reuses it after reopening', async () => {
  seed('before', 1200);
  seed('after', 1201, true);
  const progress = vi.fn();
  const first = await client.compare(
    store.databasePath,
    input,
    new AbortController().signal,
    progress
  );
  expect(first.cacheHit).toBe(false);
  expect(first.counts).toEqual({ added: 1, removed: 0, updated: 1200 });
  expect(first.updated).toHaveLength(50);
  expect(progress).toHaveBeenCalled();
  const cacheProgress = vi.fn();
  const page = await client.compare(
    store.databasePath,
    { ...input, offset: 1150 },
    new AbortController().signal,
    cacheProgress
  );
  expect(page.cacheHit).toBe(true);
  expect(page.comparisonId).toBe(first.comparisonId);
  expect(page.updated[0].key).toBe('1150');
  expect(cacheProgress).not.toHaveBeenCalled();
  store.close();
  store = new DatasetStore(join(dir, 'db.sqlite'));
  client = new ComparisonWorkerClient(workerUrl);
  const restarted = await client.compare(
    store.databasePath,
    { ...input, kind: 'added' },
    new AbortController().signal
  );
  expect(restarted.cacheHit).toBe(true);
  expect(restarted.added).toEqual([{ id: 1200, value: 'new' }]);
  const plan = inspect((db) =>
    db
      .prepare(
        'EXPLAIN QUERY PLAN SELECT data_json FROM datahub_comparison_changes WHERE comparison_id=? AND kind=? AND position>=? ORDER BY position LIMIT ?'
      )
      .all(first.comparisonId, 'updated', 1000, 50)
  );
  expect(JSON.stringify(plan)).toContain('INDEX');
});
it('invalidates cached pairs on source writes and dataset deletion, without stale or orphan changes', async () => {
  seed('before', 2);
  seed('after', 2, true);
  await client.compare(store.databasePath, input, new AbortController().signal);
  store.saveItems([
    {
      id: 'extra',
      datasetId: 'ds',
      runId: 'after',
      data: { id: 3, value: 'extra' },
      createdAt: '',
    },
  ]);
  const next = await client.compare(store.databasePath, input, new AbortController().signal);
  expect(next.cacheHit).toBe(false);
  expect(next.counts.added).toBe(1);
  store.deleteDataset('ds');
  expect(inspect((db) => db.prepare('SELECT COUNT(*) AS n FROM datahub_comparisons').get().n)).toBe(
    0
  );
  expect(
    inspect((db) => db.prepare('SELECT COUNT(*) AS n FROM datahub_comparison_changes').get().n)
  ).toBe(0);
  await expect(
    client.compare(store.databasePath, input, new AbortController().signal)
  ).rejects.toThrow('Dataset not found');
});
it('keeps direction and identity choices separate and invalidates status/data changes', async () => {
  seed('before', 2);
  seed('after', 3, true);
  const first = await client.compare(store.databasePath, input, new AbortController().signal);
  const reverse = await client.compare(
    store.databasePath,
    { ...input, beforeRunId: 'after', afterRunId: 'before', kind: 'removed' },
    new AbortController().signal
  );
  expect(reverse.comparisonId).not.toBe(first.comparisonId);
  expect(reverse.counts.removed).toBe(1);
  inspect((db) =>
    db
      .prepare('UPDATE datahub_items SET data_json=? WHERE id=?')
      .run(JSON.stringify({ id: 1, value: 'edited' }), 'after1')
  );
  expect(
    (await client.compare(store.databasePath, input, new AbortController().signal)).cacheHit
  ).toBe(false);
  store.saveRun({ ...store.getRuns('ds').find((run) => run.id === 'after')!, status: 'failed' });
  await expect(
    client.compare(store.databasePath, input, new AbortController().signal)
  ).rejects.toThrow('completed');
});
it('rolls back cancelled work, leaves no ready/partial cache and allows retry', async () => {
  seed('before', 8000);
  seed('after', 8000, true);
  const controller = new AbortController();
  await expect(
    client.compare(store.databasePath, input, controller.signal, () => controller.abort())
  ).rejects.toThrow('cancelled');
  const retry = await client.compare(store.databasePath, input, new AbortController().signal);
  expect(retry.cacheHit).toBe(false);
  expect(retry.counts.updated).toBe(8000);
  expect(inspect((db) => db.prepare('SELECT COUNT(*) AS n FROM datahub_comparisons').get().n)).toBe(
    1
  );
});
it('cancels queued work without starting it and bounds worker deadlines', async () => {
  seed('before', 5000);
  seed('after', 5000, true);
  const first = client.compare(store.databasePath, input, new AbortController().signal);
  const controller = new AbortController();
  const progress = vi.fn();
  const second = client.compare(
    store.databasePath,
    { ...input, keyField: 'missing' },
    controller.signal,
    progress
  );
  controller.abort();
  await expect(second).rejects.toThrow('cancelled');
  await first;
  expect(progress).not.toHaveBeenCalled();
  const timeout = new ComparisonWorkerClient(workerUrl, 1);
  await expect(
    timeout.compare(store.databasePath, input, new AbortController().signal)
  ).rejects.toThrow('timed out');
});
it('rejects duplicate identities and never publishes a ready cache', async () => {
  seed('before', 2);
  seed('after', 2);
  store.saveItems([
    { id: 'duplicate', datasetId: 'ds', runId: 'after', data: { id: 1 }, createdAt: '' },
  ]);
  await expect(
    client.compare(store.databasePath, input, new AbortController().signal)
  ).rejects.toThrow('duplicate');
  expect(inspect((db) => db.prepare('SELECT COUNT(*) AS n FROM datahub_comparisons').get().n)).toBe(
    0
  );
});
it('cleans expired comparisons and dependent rows without touching source records', async () => {
  seed('before', 2);
  seed('after', 2, true);
  await client.compare(store.databasePath, input, new AbortController().signal);
  inspect((db) => pruneComparisons(db, Date.now() + 31 * 86400000));
  expect(
    inspect((db) => db.prepare('SELECT COUNT(*) AS n FROM datahub_comparison_changes').get().n)
  ).toBe(0);
  expect(store.getItems('ds', 'before')).toHaveLength(2);
});
it('keeps the parent event loop responsive during a large comparison', async () => {
  seed('before', 15000);
  seed('after', 15000, true);
  let ticks = 0;
  const timer = setInterval(() => ticks++, 2);
  try {
    const result = await client.compare(store.databasePath, input, new AbortController().signal);
    expect(result.counts.updated).toBe(15000);
    expect(ticks).toBeGreaterThan(5);
  } finally {
    clearInterval(timer);
  }
});

it('rejects stale source snapshots if records change during computation', () => {
  seed('before', 1000);
  seed('after', 1000, true);
  const db = openDataHubDatabase(store.databasePath);
  let mutated = false;
  try {
    expect(() =>
      computeComparison(
        db,
        RunComparisonSchema.parse(input),
        () => {},
        (event) => {
          if (event.phase === 'reading' && !mutated) {
            mutated = true;
            store.saveItems([
              {
                id: 'concurrent',
                datasetId: 'ds',
                runId: 'after',
                data: { id: 1001 },
                createdAt: '',
              },
            ]);
          }
        }
      )
    ).toThrow('changed during comparison');
    expect(db.prepare('SELECT COUNT(*) AS n FROM datahub_comparisons').get().n).toBe(0);
  } finally {
    db.close();
  }
});
it('rolls back cache writes cancelled during the saving phase', () => {
  seed('before', 1500);
  seed('after', 1500, true);
  const db = openDataHubDatabase(store.databasePath);
  let cancelled = false;
  try {
    expect(() =>
      computeComparison(
        db,
        RunComparisonSchema.parse(input),
        () => {
          if (cancelled) throw new Error('Cancelled');
        },
        (event) => {
          if (event.phase === 'saving') cancelled = true;
        }
      )
    ).toThrow('Cancelled');
    expect(db.prepare('SELECT COUNT(*) AS n FROM datahub_comparison_changes').get().n).toBe(0);
    expect(db.prepare('PRAGMA quick_check').get().quick_check).toBe('ok');
  } finally {
    db.close();
  }
});
it('serializes concurrent identical requests so only the first computes and cancellation stays caller-scoped', async () => {
  seed('before', 1000);
  seed('after', 1001, true);
  const first = client.compare(store.databasePath, input, new AbortController().signal);
  const controller = new AbortController();
  const second = client.compare(store.databasePath, input, controller.signal);
  controller.abort();
  const third = client.compare(
    store.databasePath,
    { ...input, kind: 'added' },
    new AbortController().signal
  );
  await expect(second).rejects.toThrow('cancelled');
  expect((await first).cacheHit).toBe(false);
  expect((await third).cacheHit).toBe(true);
});

it('bounds retained cache entries and cascades evicted change rows', () => {
  inspect((db) => {
    const insert = db.prepare(
      'INSERT INTO datahub_comparisons(id,dataset_id,before_run_id,after_run_id,metadata_json,created_at) VALUES(?,?,?,?,?,?)'
    );
    for (let n = 0; n < 105; n++) {
      insert.run(String(n), 'ds', 'before', 'after', '{}', Date.now() + n);
      db.prepare('INSERT INTO datahub_comparison_changes VALUES(?,?,?,?)').run(
        String(n),
        'added',
        0,
        '{}'
      );
    }
    pruneComparisons(db);
    expect(db.prepare('SELECT COUNT(*) AS n FROM datahub_comparisons').get().n).toBe(100);
    expect(db.prepare('SELECT COUNT(*) AS n FROM datahub_comparison_changes').get().n).toBe(100);
  });
});
it('fails cleanly under write contention and remains retryable after the lock is released', async () => {
  seed('before', 100);
  seed('after', 100, true);
  const lock = openDataHubDatabase(store.databasePath);
  lock.exec('BEGIN IMMEDIATE');
  try {
    await expect(
      client.compare(store.databasePath, input, new AbortController().signal)
    ).rejects.toThrow(/locked|busy/i);
  } finally {
    lock.exec('ROLLBACK');
    lock.close();
  }
  const result = await client.compare(store.databasePath, input, new AbortController().signal);
  expect(result.cacheHit).toBe(false);
  expect(result.counts.updated).toBe(100);
});
