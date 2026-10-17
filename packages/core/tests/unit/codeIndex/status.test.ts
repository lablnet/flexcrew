import { afterEach, describe, expect, it } from 'vitest';
import { FileParseError } from '../../../src/services/codeIndex/parsing/parserWorker.js';
import { parseCodeIndexSearch } from '../../../src/services/codeIndex/runtime.js';
import type { CodeIndexStatus } from '../../../src/services/codeIndex/types.js';
import { cleanupKits, kit, realParser } from './kit.js';

afterEach(cleanupKits);

async function project(files: Record<string, string>, options: Parameters<typeof kit>[0] = { parse: realParser() }) {
  const k = kit(options);
  for (const [path, text] of Object.entries(files)) k.write(path, text, 60);
  return k;
}

describe('what the status says about languages', () => {
  it('counts files and symbols per language, most files first, and says how each was read', async () => {
    const k = await project({
      'a.ts': 'export function a() {}\nexport function b() {}', 'b.ts': 'export const c = 1;', 'x.py': 'def one():\n    return 1\n\nclass Two:\n    pass\n',
      'S.swift': 'func greet() -> Int { return 1 }', 'broken.go': 'package main\nfunc ok() {}',
    });
    await k.service.refresh();
    expect(k.service.status().languages).toEqual([
      { id: 'typescript', name: 'TypeScript', files: 2, symbols: 3, parser: 'typescript' },
      { id: 'go', name: 'Go', files: 1, symbols: 1, parser: 'tree-sitter' },
      { id: 'python', name: 'Python', files: 1, symbols: 2, parser: 'tree-sitter' },
      { id: 'swift', name: 'Swift', files: 1, symbols: 1, parser: 'tree-sitter' },
    ]);
  });

  it('leaves a file the parser failed on out of its language, and a language with no files out of the list', async () => {
    const k = await project({ 'a.ts': 'export function a() {}', 'bad.py': 'def x(): pass' }, { parse: async (path, source) => { if (path === 'bad.py') throw new FileParseError(path, 'timed out'); return realParser()(path, source); } });
    await k.service.refresh();
    expect(k.service.status().languages.map(row => [row.id, row.files])).toEqual([['typescript', 1]]);
    expect(k.service.status()).toMatchObject({ files: 1, failed: 1 });
  });

  it('follows a change to the project', async () => {
    const k = await project({ 'a.ts': 'export function a() {}' });
    await k.service.refresh();
    k.write('b.py', 'def made():\n    return 1\n');
    await k.service.refreshPaths(['b.py']);
    expect(k.service.status().languages.map(row => [row.id, row.files, row.symbols])).toEqual([['python', 1, 1], ['typescript', 1, 1]]);
  });
});

describe('telling a listener what changes', () => {
  it('announces the start, the end and the language coverage of a pass', async () => {
    const k = await project({ 'a.ts': 'export function a() {}' });
    const seen: CodeIndexStatus[] = [];
    k.service.onStatus(status => seen.push(status));
    await k.service.refresh();
    expect(seen[0]).toMatchObject({ state: 'indexing', processed: 0 });
    expect(seen.at(-1)).toMatchObject({ state: 'ready', files: 1, symbols: 1 });
    expect(seen.at(-1)!.languages).toHaveLength(1);
  });

  it('does not announce every file of a large pass', async () => {
    const files = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`f${i}.ts`, `export const v${i} = ${i};`]));
    const k = await project(files);
    const seen: CodeIndexStatus[] = [];
    k.service.onStatus(status => seen.push(status));
    await k.service.refresh();
    expect(seen.length).toBeLessThan(15);
    expect(seen.at(-1)).toMatchObject({ state: 'ready', files: 60 });
  });

  it('stops announcing to a listener that unsubscribed, and survives one that throws', async () => {
    const k = await project({ 'a.ts': 'export function a() {}' });
    const kept: string[] = [];
    const off = k.service.onStatus(status => kept.push(status.state));
    k.service.onStatus(() => { throw new Error('a bad listener'); });
    await k.service.refresh();
    const before = kept.length;
    off();
    k.service.announce();
    expect(kept).toHaveLength(before);
    expect(k.service.status().state).toBe('ready');
  });

  it('announces a failure and the stop', async () => {
    const k = await project({ 'a.ts': 'x' }, { parse: async () => { throw new Error('the parser cannot start'); } });
    const seen: CodeIndexStatus[] = [];
    k.service.onStatus(status => seen.push(status));
    await expect(k.service.refresh()).rejects.toThrow();
    expect(seen.at(-1)).toMatchObject({ state: 'error', error: 'the parser cannot start' });
    await k.service.stop();
    expect(seen.at(-1)!.state).toBe('idle');
  });

  it('lets the owner of a setting announce what the service did not change itself', async () => {
    const k = await project({ 'a.ts': 'export function a() {}' });
    await k.service.refresh();
    const seen: CodeIndexStatus[] = [];
    k.service.onStatus(status => seen.push(status));
    k.service.announce();
    expect(seen).toHaveLength(1);
    expect(seen[0]).toEqual(k.service.status());
  });
});

describe('a symbol search from the window', () => {
  it('fills in defaults, trims, and keeps only what is allowed', () => {
    expect(parseCodeIndexSearch({ query: '  pauseQueue ' })).toEqual({ query: 'pauseQueue', limit: 20, offset: 0, filters: { categories: undefined, languages: undefined, pathPrefix: undefined, exportedOnly: undefined } });
    expect(parseCodeIndexSearch({ query: 'x', limit: 500, categories: ['class', 'function'], languages: ['python'], pathPrefix: 'src/', exportedOnly: true })).toEqual({
      query: 'x', limit: 50, offset: 0, filters: { categories: ['class', 'function'], languages: ['python'], pathPrefix: 'src/', exportedOnly: true },
    });
    expect(parseCodeIndexSearch({ query: '', limit: 0 }).limit).toBe(1);
    expect(parseCodeIndexSearch({ offset: 40.7 }).offset).toBe(40);
    expect(parseCodeIndexSearch({ offset: -5 }).offset).toBe(0);
    expect(parseCodeIndexSearch({}).query).toBe('');
  });

  it.each([
    [null], [[]], ['text'], [{ query: 5 }], [{ query: 'a'.repeat(201) }], [{ query: 'a\0b' }], [{ limit: 'ten' }], [{ limit: Infinity }], [{ offset: 'ten' }], [{ offset: NaN }], [{ categories: ['nonsense'] }], [{ categories: 'class' }],
    [{ languages: ['cobol'] }], [{ languages: Array(40).fill('python') }], [{ pathPrefix: 5 }], [{ pathPrefix: 'x'.repeat(501) }], [{ exportedOnly: 'yes' }],
  ])('refuses %j', request => expect(() => parseCodeIndexSearch(request)).toThrow('Invalid symbol search'));
});
