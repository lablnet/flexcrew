import assert from 'node:assert/strict';
import { join } from 'node:path';
import { SqliteCodeIndexStore } from '../src/services/codeIndex/store/sqliteStore.js';
import { stored, sym } from '../tests/unit/codeIndex/builders.js';
import { storeContract } from '../tests/unit/codeIndex/storeContract.js';

/**
 * Native integration checks of the real SQLite store. better-sqlite3 is built for Electron, so
 * this runs under Electron's Node (the benchmark wrapper does that); there is no in-memory
 * substitute. The shared store contract runs twice, with the trigram index and without it, and
 * both must agree with the reference definition of a search.
 */
export function verifyCodeIndexSqlite(temporary: string): void {
  let counter = 0;
  const open = (trigram: boolean) => () => new SqliteCodeIndexStore(join(temporary, 'sqlite-check', `contract-${trigram}-${counter++}.sqlite`), { trigram });
  const probeWithIndex = open(true)();
  try { assert.equal(probeWithIndex.usesIndex, true, 'This SQLite must have the FTS5 trigram tokenizer, or searches fall back to scanning'); }
  finally { probeWithIndex.close(); }
  const probeWithoutIndex = open(false)();
  try { assert.equal(probeWithoutIndex.usesIndex, false); }
  finally { probeWithoutIndex.close(); }
  for (const trigram of [true, false]) {
    for (const contractCase of storeContract(open(trigram))) {
      try { contractCase.run(); }
      catch (error) { throw new Error(`SQLite store (trigram ${trigram}): ${contractCase.name}\n${error instanceof Error ? error.message : String(error)}`); }
    }
  }

  const filename = join(temporary, 'sqlite-check', 'persist.sqlite');
  const first = stored('a.ts', [sym('a.ts', 'alpha')], { imports: ['./b.js'] });
  let store = new SqliteCodeIndexStore(filename);
  try { store.update({ upserts: [first], restamps: [], removals: [] }); } finally { store.close(); }
  store = new SqliteCodeIndexStore(filename);
  try {
    assert.deepEqual(store.search({ terms: ['alpha'], mode: 'all', limit: 10 }).map(symbol => symbol.id), [first.symbols[0]!.id], 'Symbols must survive closing and reopening SQLite');
    assert.deepEqual(store.importsOf('a.ts'), ['./b.js']);
    // A failed transaction must leave the last valid state: the bad file is inserted after the good one.
    assert.throws(() => store.update({ upserts: [stored('b.ts', [sym('b.ts', 'beta')]), { ...first, path: undefined } as never], restamps: [], removals: [] }));
    assert.deepEqual(store.stamps().map(stamp => stamp.path), ['a.ts'], 'A failed update must roll back whole');
    assert.equal(store.symbolCount(), 1);
    assert.deepEqual(store.search({ terms: ['beta'], mode: 'all', limit: 10 }), [], 'The index must roll back with the table');
    store.update({ upserts: [], restamps: [], removals: ['a.ts'] });
    assert.deepEqual(store.stamps(), []);
    assert.deepEqual(store.search({ terms: ['alpha'], mode: 'all', limit: 10 }), [], 'A removed file must leave the index');
  } finally { store.close(); }
}
