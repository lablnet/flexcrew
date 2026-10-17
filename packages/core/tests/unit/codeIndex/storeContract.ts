import assert from 'node:assert/strict';
import { selectCandidates } from '../../../src/services/codeIndex/search/query.js';
import type { CodeIndexStore, CodeSymbol, SymbolQuery } from '../../../src/services/codeIndex/types.js';
import { stored, sym } from './builders.js';

export interface ContractCase { name: string; run(): void }

const ids = (symbols: readonly CodeSymbol[]) => symbols.map(symbol => symbol.id);
const query = (terms: string[], extra: Partial<SymbolQuery> = {}): SymbolQuery => ({ terms, mode: 'all', limit: 100, ...extra });

/** The files every case starts from. */
function populate(store: CodeIndexStore): CodeSymbol[] {
  const files = [
    stored('src/queue/messageQueue.ts', [
      sym('src/queue/messageQueue.ts', 'pauseQueue', { start: 0, end: 50 }),
      sym('src/queue/messageQueue.ts', 'pause_queue', { start: 60, end: 90, qualifiedName: 'pause_queue' }),
      sym('src/queue/messageQueue.ts', 'MessageQueue', { kind: 'ClassDeclaration', category: 'class', start: 100, end: 400 }),
      sym('src/queue/messageQueue.ts', 'push', { qualifiedName: 'MessageQueue.push', depth: 1, start: 120, end: 160 }),
      sym('src/queue/messageQueue.ts', 'internalHelper', { exported: false, start: 410, end: 450 }),
    ], { imports: ['./types.js', 'node:fs'], identifiers: ['pauseQueue', 'pause_queue', 'MessageQueue', 'fs'] }),
    stored('src/queue/messageQueue.test.ts', [sym('src/queue/messageQueue.test.ts', 'testPause')]),
    stored('src/billing/invoice.ts', [
      sym('src/billing/invoice.ts', 'totalDue'),
      sym('src/billing/invoice.ts', 'User', { kind: 'ClassDeclaration', category: 'class', start: 20, end: 90 }),
      sym('src/billing/invoice.ts', 'name', { qualifiedName: 'User.name', depth: 1, category: 'variable', kind: 'PropertyDeclaration', start: 30, end: 40 }),
      sym('src/billing/invoice.ts', 'userId', { category: 'variable', kind: 'VariableDeclaration', start: 95, end: 110 }),
      sym('src/billing/invoice.ts', 'Mode', { kind: 'EnumDeclaration', category: 'enum', start: 120, end: 150 }),
      sym('src/billing/invoice.ts', 'Handler', { kind: 'TypeAliasDeclaration', category: 'type', start: 160, end: 190 }),
    ], { imports: ['./messageQueue.js'], identifiers: ['totalDue', 'User', 'userId'] }),
    stored('lib/billing_tools.py', [sym('lib/billing_tools.py', 'compute_total', { language: 'python', parser: 'tree-sitter' }), sym('lib/billing_tools.py', 'naïve_total', { language: 'python', parser: 'tree-sitter' })], { identifiers: ['compute_total', 'user', 'Total'] }),
    stored('main.go', [sym('main.go', 'Run', { language: 'go', parser: 'tree-sitter' })], { identifiers: ['Run', 'main'] }),
    stored('src/Sample.User.test.ts', []),
    stored('docs/stem.spec.md', []),
    stored('stem.test.ts', []),
    stored('a/stem.spec.ts', []),
    stored('a/Stem.test.ts', []),
    stored('a/stem.test.x/readme', []),
  ];
  store.update({ upserts: files, restamps: [], removals: [] });
  return files.flatMap(file => file.symbols);
}

/**
 * What every store must do, written once and run against each implementation: in vitest against the
 * in-memory store and, because better-sqlite3 is built for Electron, in Electron against SQLite
 * (scripts/code-index-sqlite-check.ts). `search` is held to the reference definition
 * (`selectCandidates`) on a battery of queries, so the two can never rank differently.
 */
export function storeContract(make: () => CodeIndexStore): ContractCase[] {
  const fresh = () => { const store = make(); const all = populate(store); return { store, all }; };
  const cases: ContractCase[] = [];
  const add = (name: string, run: (ctx: ReturnType<typeof fresh>) => void) => cases.push({ name, run: () => { const ctx = fresh(); try { run(ctx); } finally { ctx.store.close(); } } });

  add('keeps stamps, problems and imports', ({ store }) => {
    store.update({ upserts: [stored('bad.ts', [], { problem: { reason: 'parse-failed', detail: 'timed out' } })], restamps: [], removals: [] });
    const stamps = new Map(store.stamps().map(stamp => [stamp.path, stamp]));
    assert.deepEqual(stamps.get('bad.ts'), { path: 'bad.ts', hash: 'hash-bad.ts', size: 100, mtimeMs: 1_000, indexedAt: 10_000, problem: { reason: 'parse-failed', detail: 'timed out' } });
    assert.equal('problem' in stamps.get('main.go')!, false);
    assert.deepEqual(store.importsOf('src/queue/messageQueue.ts'), ['./types.js', 'node:fs']);
    assert.equal(store.importsOf('missing.ts'), undefined);
    assert.deepEqual(store.stamps().map(stamp => stamp.path), [...stamps.keys()].sort());
  });

  add('replaces the symbols of an upserted file and forgets those of a removed one', ({ store }) => {
    store.update({ upserts: [stored('main.go', [sym('main.go', 'Walk', { language: 'go' })])], restamps: [], removals: ['lib/billing_tools.py'] });
    assert.deepEqual(store.search(query(['run'])).map(symbol => symbol.name), []);
    assert.deepEqual(store.search(query(['walk'])).map(symbol => symbol.name), ['Walk']);
    assert.deepEqual(store.search(query(['computetotal'])), []);
    assert.equal(store.importsOf('lib/billing_tools.py'), undefined);
  });

  add('moves a stamp without touching the symbols', ({ store }) => {
    const before = ids(store.symbolsOf('main.go'));
    store.update({ upserts: [], restamps: [{ path: 'main.go', hash: 'new', size: 5, mtimeMs: 7, indexedAt: 9 }], removals: [] });
    assert.deepEqual(store.stamps().find(stamp => stamp.path === 'main.go'), { path: 'main.go', hash: 'new', size: 5, mtimeMs: 7, indexedAt: 9 });
    assert.deepEqual(ids(store.symbolsOf('main.go')), before);
    assert.equal(store.symbolCount() > 0, true);
  });

  add('finds a name whatever its style, by the whole term', ({ store }) => {
    assert.deepEqual(store.search(query(['pausequeue'])).map(symbol => symbol.name).sort(), ['pauseQueue', 'pause_queue']);
    // `push` is inside MessageQueue, and the helper and the test sit in a queue folder.
    assert.deepEqual(store.search(query(['queue'])).map(symbol => symbol.name).sort(), ['MessageQueue', 'internalHelper', 'pauseQueue', 'pause_queue', 'push', 'testPause']);
  });

  add('finds a term shorter than three characters', ({ store }) => {
    assert.deepEqual(store.search(query(['id'])).map(symbol => symbol.name), ['userId']);
    assert.deepEqual(store.search(query(['go'])).map(symbol => symbol.path).includes('main.go'), true);
  });

  add('matches the qualified name and the path, and a term cannot span two folders', ({ store }) => {
    assert.deepEqual(store.search(query(['username'])).map(symbol => symbol.qualifiedName), ['User.name']);
    assert.deepEqual(new Set(store.search(query(['billing'])).map(symbol => symbol.path)), new Set(['src/billing/invoice.ts', 'lib/billing_tools.py']));
    assert.deepEqual(store.search(query(['srcbilling'])), []);
    assert.deepEqual(store.search(query(['billingtools'])), []);
  });

  add('needs every term in all mode and one in any mode', ({ store }) => {
    assert.deepEqual(store.search(query(['billing', 'total'])).map(symbol => symbol.name).sort(), ['compute_total', 'naïve_total', 'totalDue']);
    assert.deepEqual(store.search(query(['queue', 'total'])), []);
    assert.deepEqual(new Set(store.search(query(['run', 'userid'], { mode: 'any' })).map(symbol => symbol.name)), new Set(['Run', 'userId']));
  });

  add('lists symbols a page at a time, in file order, with the total', ({ store, all }) => {
    const first = store.list({}, 0, 4);
    assert.equal(first.total, all.length);
    assert.equal(first.symbols.length, 4);
    // File path order, then source order inside a file.
    const paths = first.symbols.map(symbol => symbol.path);
    assert.deepEqual(paths, [...paths].sort());
    const paged = [0, 4, 8, 12].flatMap(offset => store.list({}, offset, 4).symbols);
    assert.deepEqual(ids(paged), ids(store.list({}, 0, 100).symbols));
    assert.equal(new Set(ids(paged)).size, all.length);
    assert.deepEqual(store.list({}, 100, 4).symbols, []);
    const classes = store.list({ categories: ['class'] }, 0, 10);
    assert.deepEqual(classes.symbols.map(symbol => symbol.name).sort(), ['MessageQueue', 'User']);
    assert.equal(classes.total, 2);
    assert.equal(store.list({ languages: ['python'], exportedOnly: true }, 0, 10).total, 2);
    assert.equal(store.list({ pathPrefix: 'src/billing' }, 0, 10).total, 6);
  });

  add('keeps letters beyond ASCII', ({ store }) => {
    assert.deepEqual(store.search(query(['naïve'])).map(symbol => symbol.name), ['naïve_total']);
  });

  add('filters by category, language, exported and path', ({ store }) => {
    assert.deepEqual(store.search(query(['user'], { categories: ['class'] })).map(symbol => symbol.name), ['User']);
    assert.deepEqual(store.search(query(['user'], { categories: ['class', 'variable'] })).map(symbol => symbol.name).sort(), ['User', 'name', 'userId']);
    assert.deepEqual(store.search(query(['total'], { languages: ['python'] })).map(symbol => symbol.name).sort(), ['compute_total', 'naïve_total']);
    assert.deepEqual(store.search(query(['helper'], { exportedOnly: true })), []);
    assert.deepEqual(store.search(query(['helper'])).map(symbol => symbol.name), ['internalHelper']);
    assert.deepEqual(store.search(query(['total'], { pathPrefix: 'src' })).map(symbol => symbol.path), ['src/billing/invoice.ts']);
    assert.deepEqual(store.search(query(['total'], { pathPrefix: './src/billing/' })).map(symbol => symbol.path), ['src/billing/invoice.ts']);
    assert.deepEqual(store.search(query(['total'], { pathPrefix: 'src/billing/invoice.ts' })).map(symbol => symbol.path), ['src/billing/invoice.ts']);
    assert.deepEqual(store.search(query(['total'], { pathPrefix: 'src/bill' })), []);
    assert.deepEqual(store.search(query(['total'], { categories: [] })), []);
  });

  add('orders candidates: exact name, name prefix, shorter name, then id', ({ store }) => {
    store.update({ upserts: [stored('x/order.ts', [sym('x/order.ts', 'queue'), sym('x/order.ts', 'queueLength'), sym('x/order.ts', 'queued'), sym('x/order.ts', 'deepQueueThing'), sym('x/order.ts', 'aQueue')])], restamps: [], removals: [] });
    assert.deepEqual(store.search(query(['queue'], { pathPrefix: 'x' })).map(symbol => symbol.name), ['queue', 'queued', 'queueLength', 'aQueue', 'deepQueueThing']);
    assert.deepEqual(store.search(query(['queue'], { pathPrefix: 'x', limit: 2 })).map(symbol => symbol.name), ['queue', 'queued']);
  });

  add('looks symbols up by id and by file, in source order', ({ store, all }) => {
    const push = all.find(symbol => symbol.name === 'push')!;
    assert.deepEqual(store.symbolById(push.id), push);
    assert.equal(store.symbolById('nope'), undefined);
    assert.deepEqual(store.symbolsOf('src/queue/messageQueue.ts').map(symbol => symbol.name), ['pauseQueue', 'pause_queue', 'MessageQueue', 'push', 'internalHelper']);
    assert.deepEqual(store.symbolsOf('nothing.ts'), []);
  });

  add('lists only type-like symbols by name', ({ store }) => {
    assert.deepEqual(store.typesNamed(['User', 'Mode', 'Handler', 'push', 'MessageQueue']).map(symbol => symbol.name), ['User', 'Mode', 'Handler', 'MessageQueue']);
    assert.deepEqual(store.typesNamed([]), []);
    assert.deepEqual(store.typesNamed(['name']), []);
  });

  add('finds the test files that sit beside a source file, by basename and with case', ({ store }) => {
    assert.deepEqual(store.testFilesFor('stem', 10), ['a/stem.spec.ts', 'docs/stem.spec.md', 'stem.test.ts']);
    assert.deepEqual(store.testFilesFor('stem', 2), ['a/stem.spec.ts', 'docs/stem.spec.md']);
    assert.deepEqual(store.testFilesFor('Stem', 10), ['a/Stem.test.ts']);
    assert.deepEqual(store.testFilesFor('messageQueue', 10), ['src/queue/messageQueue.test.ts']);
    assert.deepEqual(store.testFilesFor('st*m', 10), []);
  });

  add('finds the files that use a name: the whole word, in any case', ({ store }) => {
    assert.deepEqual(store.filesWithWord('User', 10), ['lib/billing_tools.py', 'src/billing/invoice.ts']);
    assert.deepEqual(store.filesWithWord('user', 10), ['lib/billing_tools.py', 'src/billing/invoice.ts']);
    assert.deepEqual(store.filesWithWord('pause_queue', 10), ['src/queue/messageQueue.ts']);
    assert.deepEqual(store.filesWithWord('pause', 10), [], 'a piece of a name is not the name');
    assert.deepEqual(store.filesWithWord('Queue', 10), [], 'MessageQueue is another word');
    assert.deepEqual(store.filesWithWord('User', 1), ['lib/billing_tools.py']);
    assert.deepEqual(store.filesWithWord('nothing', 10), []);
  });

  add('replaces the words of an upserted file, forgets those of a removed one, and keeps them when only the stamp moves', ({ store }) => {
    store.update({ upserts: [stored('src/billing/invoice.ts', [], { identifiers: ['other'] })], restamps: [], removals: [] });
    assert.deepEqual(store.filesWithWord('User', 10), ['lib/billing_tools.py']);
    assert.deepEqual(store.filesWithWord('other', 10), ['src/billing/invoice.ts']);
    store.update({ upserts: [], restamps: [{ path: 'main.go', hash: 'new', size: 5, mtimeMs: 7, indexedAt: 9 }], removals: ['lib/billing_tools.py'] });
    assert.deepEqual(store.filesWithWord('Run', 10), ['main.go']);
    assert.deepEqual(store.filesWithWord('User', 10), []);
    store.update({ upserts: [stored('main.go', [], { identifiers: [] })], restamps: [], removals: [] });
    assert.deepEqual(store.filesWithWord('Run', 10), []);
  });

  add('lists what each file that imports anything imports', ({ store }) => {
    assert.deepEqual(store.allImports(), [{ path: 'src/billing/invoice.ts', imports: ['./messageQueue.js'] }, { path: 'src/queue/messageQueue.ts', imports: ['./types.js', 'node:fs'] }]);
  });

  add('counts symbols per language and parser', ({ store }) => {
    assert.deepEqual(store.languageStats(), [
      { language: 'go', parser: 'tree-sitter', symbols: 1 },
      { language: 'python', parser: 'tree-sitter', symbols: 2 },
      { language: 'typescript', parser: 'typescript', symbols: 12 },
    ]);
  });

  add('counts its symbols', ({ store, all }) => {
    assert.equal(store.symbolCount(), all.length);
  });

  add('answers every query as the reference definition does', ({ store, all }) => {
    const battery: SymbolQuery[] = [
      query(['queue']), query(['pausequeue']), query(['pause']), query(['pause', 'queue']), query(['queue', 'pause'], { mode: 'any' }),
      query(['user']), query(['username']), query(['id']), query(['go']), query(['t']), query(['to']), query(['total']), query(['total', 'billing']),
      query(['billing'], { categories: ['function'] }), query(['billing'], { languages: ['typescript'] }), query(['billing'], { pathPrefix: 'lib' }),
      query(['e'], { exportedOnly: true }), query(['e'], { limit: 3 }), query(['naïve']), query(['srcqueue']), query(['messagequeue']),
      query(['run', 'pause', 'userid'], { mode: 'any' }), query(['a', 'b'], { mode: 'any' }), query(['zzz']), query([]),
    ];
    for (const q of battery) assert.deepEqual(ids(store.search(q)), ids(selectCandidates(all, q)), `query ${JSON.stringify(q)}`);
  });

  return cases;
}
