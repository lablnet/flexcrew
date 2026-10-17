import { afterEach, describe, expect, it } from 'vitest';
import { cleanupKits, kit, realParser } from './kit.js';

afterEach(cleanupKits);

async function project(files: Record<string, string>) {
  const k = kit({ parse: realParser() });
  for (const [path, text] of Object.entries(files)) k.write(path, text, 60);
  return k;
}

const QUEUE = 'export function pauseQueue() {\n  return pauseQueue.length;\n}\nexport const LIMIT = 3;\n';
const APP = "import { pauseQueue } from './queue.js';\nexport function run() {\n  pauseQueue();\n  return LIMIT;\n}\n";
const OTHER = "// pauseQueue is described here\nconst pauseQueue = 1;\nexport const copy = pauseQueue + 1;\n";

describe('what a file imports and who imports it', () => {
  it('matches relative imports to files and leaves libraries as written', async () => {
    const k = await project({ 'src/queue.ts': QUEUE, 'src/app.ts': `import fs from 'node:fs';\nimport React from 'react';\n${APP}`, 'src/legacy.js': "const q = require('./queue.js');\nmodule.exports = q;" });
    expect(await k.service.imports('src/app.ts')).toEqual({ path: 'src/app.ts', resolved: [{ path: 'src/queue.ts', spec: './queue.js', kind: 'relative' }], external: ['node:fs', 'react'] });
    expect((await k.service.imports('src/legacy.js')).resolved.map(item => item.path)).toEqual(['src/queue.ts']);
    expect((await k.service.importers('src/queue.ts')).importers.map(item => item.path)).toEqual(['src/app.ts', 'src/legacy.js']);
    expect((await k.service.importers('src/app.ts')).importers).toEqual([]);
  });

  it('follows a new file, an edit and a deletion', async () => {
    const k = await project({ 'src/queue.ts': QUEUE, 'src/app.ts': APP });
    // With a live watcher a query does not walk the project again, so only a path pass can bring the graph up to date.
    k.service.watch();
    await k.service.refresh();
    expect((await k.service.importers('src/queue.ts')).importers.map(item => item.path)).toEqual(['src/app.ts']);
    k.write('src/second.ts', "import { LIMIT } from './queue.js';\nexport const twice = LIMIT * 2;");
    await k.service.refreshPaths(['src/second.ts']);
    expect((await k.service.importers('src/queue.ts')).importers.map(item => item.path)).toEqual(['src/app.ts', 'src/second.ts']);
    k.write('src/app.ts', 'export function run() { return 1; }');
    await k.service.refreshPaths(['src/app.ts']);
    expect((await k.service.importers('src/queue.ts')).importers.map(item => item.path)).toEqual(['src/second.ts']);
  });

  it('resolves Python and Go imports through the real parsers', async () => {
    const k = await project({
      'pkg/__init__.py': '', 'pkg/util.py': 'def helper():\n    return 1\n', 'pkg/main.py': 'from . import util\nfrom .util import helper\nimport os\n\ndef run():\n    return helper()\n',
      'cmd/main.go': 'package main\n\nimport (\n\t"fmt"\n\t"example.com/app/internal/billing"\n)\n\nfunc main() { fmt.Println(billing.Total()) }\n',
      'internal/billing/total.go': 'package billing\n\nfunc Total() int { return 1 }\n',
    });
    expect((await k.service.imports('pkg/main.py')).resolved.map(item => item.path).sort()).toEqual(['pkg/__init__.py', 'pkg/util.py']);
    expect((await k.service.imports('cmd/main.go')).resolved.map(item => item.path)).toEqual(['internal/billing/total.go']);
    expect((await k.service.importers('internal/billing/total.go')).importers.map(item => item.path)).toEqual(['cmd/main.go']);
  });

  it('answers for unknown or unsafe paths with nothing', async () => {
    const k = await project({ 'src/queue.ts': QUEUE });
    for (const path of ['nope.ts', '../outside.ts', '/etc/passwd']) {
      expect((await k.service.imports(path)).resolved).toEqual([]);
      expect((await k.service.importers(path)).importers).toEqual([]);
    }
  });
});

describe('where a name is used', () => {
  it('lists the definition file first, then files that import it, then others using the name, and skips comments and the declaration', async () => {
    const k = await project({ 'src/queue.ts': QUEUE, 'src/app.ts': APP, 'src/other.ts': OTHER, 'src/unrelated.ts': 'export const x = 1;' });
    const [symbol] = await k.service.search('pauseQueue', 5, { pathPrefix: 'src/queue.ts' });
    const result = await k.service.references({ id: symbol!.id });
    expect(result.definition).toEqual({ id: symbol!.id, path: 'src/queue.ts', line: 1 });
    expect(result.sites.map(site => [site.path, site.line, site.via])).toEqual([
      ['src/queue.ts', 2, 'same-file'], ['src/app.ts', 1, 'imports-definition'], ['src/app.ts', 3, 'imports-definition'], ['src/other.ts', 2, 'same-name'], ['src/other.ts', 3, 'same-name'],
    ]);
    expect(result.sites[2]!.text).toBe('pauseQueue();');
    expect(result).toMatchObject({ totalSites: 5, filesRead: 3, moreFiles: false, name: 'pauseQueue' });
    expect(result.basis).toContain('whole word');
  });

  it('finds the uses of a bare name, all of them unresolved by scope', async () => {
    const k = await project({ 'src/queue.ts': QUEUE, 'src/app.ts': APP });
    const result = await k.service.references({ name: 'LIMIT' });
    expect(result.definition).toBeUndefined();
    expect(result.sites.map(site => [site.path, site.line, site.via])).toEqual([['src/app.ts', 4, 'same-name'], ['src/queue.ts', 4, 'same-name']]);
  });

  it('reads current source, so a use added since indexing is found', async () => {
    const k = await project({ 'src/queue.ts': QUEUE, 'src/app.ts': APP });
    const [symbol] = await k.service.search('pauseQueue');
    k.write('src/app.ts', `${APP}\nexport const again = pauseQueue();\n`);
    const result = await k.service.references({ id: symbol!.id });
    expect(result.sites.filter(site => site.path === 'src/app.ts').map(site => site.line)).toEqual([1, 3, 7]);
  });

  it('caps what one file contributes and what is returned, and says what the total is', async () => {
    const calls = Array.from({ length: 12 }, (_, i) => `  helper(${i});`).join('\n');
    const k = await project({ 'src/helper.ts': 'export function helper(n: number) { return n; }', 'src/a.ts': `import { helper } from './helper.js';\nexport function a() {\n${calls}\n}`, 'src/b.ts': `import { helper } from './helper.js';\nexport function b() {\n${calls}\n}` });
    const [symbol] = await k.service.search('helper', 5, { pathPrefix: 'src/helper.ts' });
    const result = await k.service.references({ id: symbol!.id });
    expect(result.totalSites).toBe(26);
    expect(result.sites).toHaveLength(10);
    expect(result.sites.filter(site => site.path === 'src/a.ts')).toHaveLength(5);
    expect((await k.service.references({ id: symbol!.id }, { limit: 3 })).sites).toHaveLength(3);
  });

  it('does not match part of another name or a different case', async () => {
    const k = await project({ 'src/a.ts': 'export function load() {}\nexport function loadAll() { return Load; }\nexport const preload = load_x;', 'src/b.ts': 'import { load } from "./a.js"; load();' });
    const [symbol] = await k.service.search('load', 5, { pathPrefix: 'src/a.ts', categories: ['function'] });
    expect(symbol!.name).toBe('load');
    expect((await k.service.references({ id: symbol!.id })).sites.map(site => [site.path, site.line])).toEqual([['src/b.ts', 1]]);
  });

  it('refuses a name that is not a plain identifier, and a symbol id that no longer exists', async () => {
    const k = await project({ 'src/queue.ts': QUEUE });
    await expect(k.service.references({ name: 'a.b' })).rejects.toThrow('plain name');
    await expect(k.service.references({})).rejects.toThrow('plain name');
    await expect(k.service.references({ id: 'deadbeef' })).rejects.toThrow('no longer exists');
  });

  it('works in languages whose imports it cannot match, by name alone', async () => {
    const k = await project({ 'A.cs': 'namespace X { public class Greeter { public string Hello() { return "hi"; } } }', 'B.cs': 'namespace Y { public class Use { void Go() { new X.Greeter().Hello(); } } }' });
    const [hello] = await k.service.search('Hello');
    const result = await k.service.references({ id: hello!.id });
    expect(result.sites.map(site => [site.path, site.via])).toEqual([['B.cs', 'same-name']]);
  });
});

describe('references as an agent reads them', () => {
  it('says each path and reason once and keeps every line', async () => {
    const { referencesForAgent } = await import('../../../src/services/codeIndex/indexing/queryHelpers.js');
    const result = referencesForAgent({
      name: 'run', definition: { id: 'x', path: 'a.ts', line: 3 },
      sites: [{ path: 'a.ts', line: 3, text: 'function run()', via: 'same-file' }, { path: 'b.ts', line: 1, text: 'run()', via: 'imports-definition' }, { path: 'b.ts', line: 9, text: 'run(1)', via: 'imports-definition' }],
      totalSites: 3, filesRead: 2, moreFiles: false, basis: 'long',
    });
    expect(result.definition).toBe('a.ts:3');
    expect(result.files).toEqual([
      { path: 'a.ts', via: 'same-file', lines: [[3, 'function run()']] },
      { path: 'b.ts', via: 'imports-definition', lines: [[1, 'run()'], [9, 'run(1)']] },
    ]);
    expect(result).not.toHaveProperty('totalSites');
    expect(result).not.toHaveProperty('more');
    expect(referencesForAgent({ name: 'run', sites: [], totalSites: 7, filesRead: 1, moreFiles: true, basis: '' })).toEqual({ files: [], totalSites: 7, more: true });
  });
});
