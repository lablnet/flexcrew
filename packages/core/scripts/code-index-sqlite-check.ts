import assert from 'node:assert/strict';
import { join } from 'node:path';
import { SqliteCodeIndexStore } from '../src/services/codeIndex/store/sqliteStore.js';
import type { IndexedFile } from '../src/services/codeIndex/types.js';

/** Native integration checks use the same ABI as the benchmark; no in-memory substitute. */
export function verifyCodeIndexSqlite(temporary: string): void {
  const filename = join(temporary, 'sqlite-check', 'index.sqlite');
  const first: IndexedFile = { path: 'a.ts', hash: 'first', symbols: [], imports: ['./b.js'], size: 10, mtimeMs: 1_000, indexedAt: 5_000 };
  let store = new SqliteCodeIndexStore(filename);
  try { store.replace([first]); } finally { store.close(); }
  store = new SqliteCodeIndexStore(filename);
  try {
    assert.deepEqual(store.files(), [first], 'Metadata must survive closing and reopening SQLite');
    const second = { ...first, hash: 'second' };
    store.replace([second]);
    assert.deepEqual(store.files(), [second], 'Changed file hashes must replace metadata');
    const third = { ...second, hash: 'third', problem: { reason: 'parse-failed' as const, detail: 'timed out' } };
    store.update([third, { ...first, path: 'b.ts' }], []);
    assert.deepEqual(store.files(), [third, { ...first, path: 'b.ts' }], 'An update must add files and keep a recorded problem');
    store.update([], ['b.ts']);
    assert.deepEqual(store.files(), [third], 'An update must remove the files it names');
    store.replace([second]);
    assert.throws(() => store.replace([{ ...first, path: undefined } as unknown as IndexedFile]));
    assert.deepEqual(store.files(), [second], 'A failed transaction must preserve the last valid snapshot');
    store.replace([]);
    assert.deepEqual(store.files(), [], 'Deleted source files must be removed from SQLite');
  } finally { store.close(); }
}
