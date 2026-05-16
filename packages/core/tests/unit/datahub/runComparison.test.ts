import { afterEach, beforeEach, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatasetStore } from '../../../src/services/datahub/datasetStore.js';
import { compareDatasetRuns } from '../../../src/services/datahub/runComparison.js';
let store: DatasetStore, dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'comparison-'));
  store = new DatasetStore(join(dir, 'test.sqlite'));
  store.saveDataset({
    id: 'ds',
    name: 'Rows',
    schema: { id: 'string' },
    createdAt: '',
    updatedAt: '',
  });
});
afterEach(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});
/** Persist deterministic snapshots through the same store used by real extraction. */
function run(
  id: string,
  rows: Record<string, unknown>[],
  status: 'completed' | 'failed' = 'completed'
) {
  store.saveRun({ id, datasetId: 'ds', status, rowCount: rows.length, createdAt: '' });
  store.saveItems(
    rows.map((data, i) => ({ id: id + i, datasetId: 'ds', runId: id, data, createdAt: '' }))
  );
}
const input = { datasetId: 'ds', beforeRunId: 'a', afterRunId: 'b', keyField: 'id' };
it('compares all records and returns bounded pages with highlighted field changes', () => {
  run(
    'a',
    Array.from({ length: 125 }, (_, id) => ({ id, value: 'before', nested: { a: 1, b: 2 } }))
  );
  run(
    'b',
    Array.from({ length: 126 }, (_, id) => ({ id, value: 'after', nested: { b: 2, a: 1 } }))
  );
  const result = compareDatasetRuns(store, input);
  expect(result.counts).toEqual({ added: 1, removed: 0, updated: 125 });
  expect(result.updated).toHaveLength(50);
  expect(result.updated[0].changedFields).toEqual(['value']);
  expect(compareDatasetRuns(store, { ...input, offset: 100 }).updated).toHaveLength(25);
  expect(compareDatasetRuns(store, { ...input, kind: 'added' }).added).toEqual([
    { id: 125, value: 'after', nested: { b: 2, a: 1 } },
  ]);
});
it('supports reversing direction and removed fields', () => {
  run('a', [{ id: 'x', old: 'removed' }, { id: 'y' }]);
  run('b', [{ id: 'x', added: 'new' }, { id: 'z' }]);
  expect(compareDatasetRuns(store, input).updated[0].changedFields).toEqual(['old', 'added']);
  expect(
    compareDatasetRuns(store, { ...input, beforeRunId: 'b', afterRunId: 'a', kind: 'removed' })
      .removed
  ).toEqual([{ id: 'z' }]);
});
it('rejects another dataset, failed runs, identical runs and invalid paging', () => {
  run('a', [{ id: 1 }]);
  run('b', [], 'failed');
  expect(() => compareDatasetRuns(store, input)).toThrow('completed');
  expect(() => compareDatasetRuns(store, { ...input, afterRunId: 'other-dataset-run' })).toThrow(
    'belonging'
  );
  expect(() => compareDatasetRuns(store, { ...input, afterRunId: 'a' })).toThrow('different');
  expect(() => compareDatasetRuns(store, { ...input, offset: -1 })).toThrow();
});
it('rejects duplicate or missing identity values rather than hiding records', () => {
  run('a', [{ id: 1 }]);
  run('b', [{ id: 1 }, { id: 1 }]);
  expect(() => compareDatasetRuns(store, input)).toThrow('duplicate');
  expect(() => compareDatasetRuns(store, { ...input, keyField: 'missing' })).toThrow('unique');
});
it('ignores row and object property order', () => {
  run('a', [{ id: 1, v: { x: 1, y: 2 } }, { id: 2 }]);
  run('b', [{ id: 2 }, { v: { y: 2, x: 1 }, id: 1 }]);
  expect(compareDatasetRuns(store, input).counts).toEqual({ added: 0, removed: 0, updated: 0 });
});
