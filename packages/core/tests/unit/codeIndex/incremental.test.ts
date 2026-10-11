import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { CodeIndexPolicy } from '../../../src/services/codeIndex/discovery/indexPolicy.js';
import { classifyChange } from '../../../src/services/codeIndex/indexing/changes.js';
import { CodeIndexService } from '../../../src/services/codeIndex/indexing/CodeIndexService.js';
import { RACY_WINDOW_MS, statUnchanged } from '../../../src/services/codeIndex/indexing/fileStamp.js';
import { FileParseError } from '../../../src/services/codeIndex/parsing/parserWorker.js';
import { parseCode } from '../../../src/services/codeIndex/parsing/typescript/tsParser.js';
import { MemoryStore } from './memoryStore.js';

const roots: string[] = [];
const services: CodeIndexService[] = [];
afterEach(async () => {
  await Promise.all(services.splice(0).map(service => service.stop()));
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

type Parse = (path: string, source: string) => Promise<ReturnType<typeof parseCode>>;

/** A project in a temporary folder, an index over it, and counters for what the index did. */
function kit(options: { parse?: Parse; now?: () => number } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'flexcrew-incremental-')); roots.push(root);
  const store = new MemoryStore();
  const workspace = new Workspace(root);
  const reads = new Map<string, number>();
  const readFile = workspace.readFile.bind(workspace);
  workspace.readFile = (...args: Parameters<Workspace['readFile']>) => { reads.set(args[0], (reads.get(args[0]) ?? 0) + 1); return readFile(...args); };
  const parse = vi.fn<Parse>(options.parse ?? (async (path, source) => parseCode(ts, path, source)));
  const service = new CodeIndexService({ workspace, openStore: () => store, enabled: () => true, parse, now: options.now });
  services.push(service);
  const write = (path: string, text: string, ageSeconds = 0) => {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), text);
    if (ageSeconds) { const when = Date.now() / 1000 - ageSeconds; utimesSync(join(root, path), when, when); }
  };
  return { root, store, workspace, service, parse, reads, write, readsOf: (path: string) => reads.get(path) ?? 0 };
}

describe('files the parser cannot read', () => {
  const bad: Parse = async (path, source) => {
    if (path === 'bad.ts') throw new FileParseError(path, 'the parser timed out');
    return parseCode(ts, path, source);
  };

  it('records the file, keeps indexing the others and reports it', async () => {
    const k = kit({ parse: bad });
    k.write('bad.ts', 'export function broken() {}'); k.write('good.ts', 'export function fine() {}');
    await k.service.refresh();
    expect(k.service.status()).toMatchObject({ state: 'ready', files: 1, failed: 1, skipped: 0 });
    expect(k.service.status().problems).toEqual([{ path: 'bad.ts', reason: 'parse-failed', detail: 'the parser timed out' }]);
    expect((await k.service.search('fine'))[0]?.name).toBe('fine');
    expect(await k.service.outline('bad.ts')).toEqual([]);
    expect(k.store.rows.map(row => [row.path, row.problem?.reason])).toEqual([['bad.ts', 'parse-failed'], ['good.ts', undefined]]);
  });

  it('does not try the same content again, and tries again when the file changes', async () => {
    const k = kit({ parse: bad });
    k.write('bad.ts', 'export function broken() {}', 60);
    await k.service.refresh(); await k.service.refresh();
    expect(k.parse).toHaveBeenCalledTimes(1);
    k.write('bad.ts', 'export function changed() {}');
    await k.service.refresh();
    expect(k.parse).toHaveBeenCalledTimes(2);
  });

  it('keeps remembering a failure after a restart', async () => {
    const k = kit({ parse: bad });
    k.write('bad.ts', 'export function broken() {}', 60);
    await k.service.refresh(); await k.service.stop();
    await k.service.refresh();
    expect(k.parse).toHaveBeenCalledTimes(1);
    expect(k.service.status()).toMatchObject({ failed: 1, files: 0 });
  });

  it('treats any other failure as the pass failing, and records nothing', async () => {
    const k = kit({ parse: async () => { throw new Error('the parser cannot start'); } });
    k.write('a.ts', 'export function a() {}');
    await expect(k.service.refresh()).rejects.toThrow('cannot start');
    expect(k.service.status()).toMatchObject({ state: 'error', error: 'the parser cannot start' });
    expect(k.store.rows).toEqual([]);
  });

  it('records a binary file once and counts it as skipped', async () => {
    const k = kit();
    k.write('blob.ts', 'export const a = 1;\0\0', 60);
    await k.service.refresh(); await k.service.refresh();
    expect(k.parse).not.toHaveBeenCalled();
    expect(k.readsOf('blob.ts')).toBe(1);
    expect(k.service.status()).toMatchObject({ files: 0, skipped: 1, failed: 0, problems: [{ path: 'blob.ts', reason: 'binary' }] });
  });

  it('counts a file that is too large as skipped without reading it', async () => {
    const k = kit();
    k.write('huge.ts', `export const a = "${'x'.repeat(1_000_001)}";`);
    await k.service.refresh();
    expect(k.readsOf('huge.ts')).toBe(0);
    expect(k.service.status()).toMatchObject({ skipped: 1, problems: [{ path: 'huge.ts', reason: 'too-large' }] });
    expect(k.store.rows).toEqual([]);
  });

  it('reports at most 50 problems but counts them all', async () => {
    const k = kit();
    for (let i = 0; i < 60; i++) k.write(`b${String(i).padStart(2, '0')}.ts`, 'x\0');
    await k.service.refresh();
    expect(k.service.status().skipped).toBe(60);
    expect(k.service.status().problems).toHaveLength(50);
  });
});

describe('reading a file only when its stat cannot vouch for it', () => {
  it('does not read an unchanged file again', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh(); await k.service.refresh(); await k.service.refresh();
    expect(k.readsOf('a.ts')).toBe(1);
    expect(k.parse).toHaveBeenCalledTimes(1);
  });

  it('does not read an unchanged file after a restart either', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh(); await k.service.stop(); await k.service.refresh();
    expect(k.readsOf('a.ts')).toBe(1);
  });

  it('reads a file edited in the last moments, finds its content unchanged, and then trusts its stat', async () => {
    let clock = Date.now();
    const k = kit({ now: () => clock });
    k.write('a.ts', 'export function a() {}');
    await k.service.refresh();
    expect(k.readsOf('a.ts')).toBe(1);
    await k.service.refresh();
    expect(k.readsOf('a.ts')).toBe(2);
    expect(k.parse).toHaveBeenCalledTimes(1);
    clock += RACY_WINDOW_MS + 10;
    await k.service.refresh(); // re-reads once more, now old enough to be trusted afterwards
    clock += 1;
    await k.service.refresh();
    expect(k.readsOf('a.ts')).toBe(3);
    expect(k.parse).toHaveBeenCalledTimes(1);
  });

  it('catches an edit that keeps both size and modification time', async () => {
    const k = kit();
    k.write('a.ts', 'export function one() { return 1; }');
    const { atime, mtime } = statSync(join(k.root, 'a.ts'));
    await k.service.refresh();
    k.write('a.ts', 'export function two() { return 2; }');
    utimesSync(join(k.root, 'a.ts'), atime, mtime);
    expect(statSync(join(k.root, 'a.ts')).mtimeMs).toBe(mtime.getTime());
    await k.service.refresh();
    expect((await k.service.search('two'))[0]?.name).toBe('two');
    expect(await k.service.search('one')).toEqual([]);
  });

  it('notices an edit, a deletion and a new file', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60); k.write('b.ts', 'export function b() {}', 60);
    await k.service.refresh();
    k.write('a.ts', 'export function a2() {}'); unlinkSync(join(k.root, 'b.ts')); k.write('c.ts', 'export function c() {}');
    await k.service.refresh();
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts', 'c.ts']);
    expect(k.service.status()).toMatchObject({ files: 2, symbols: 2 });
  });

  it('does not trust a stamp that claims the file was read before its own modification', () => {
    const file = { size: 5, mtimeMs: 10_000, indexedAt: 9_000 };
    expect(statUnchanged(file, { size: 5, mtimeMs: 10_000 })).toBe(false);
  });

  it('trusts a stat only when size and time match and the file was still before it was read', () => {
    const file = { size: 5, mtimeMs: 10_000, indexedAt: 10_000 + RACY_WINDOW_MS + 1 };
    expect(statUnchanged(file, { size: 5, mtimeMs: 10_000 })).toBe(true);
    expect(statUnchanged(file, { size: 6, mtimeMs: 10_000 })).toBe(false);
    expect(statUnchanged(file, { size: 5, mtimeMs: 10_001 })).toBe(false);
    expect(statUnchanged({ ...file, indexedAt: 10_000 + RACY_WINDOW_MS }, { size: 5, mtimeMs: 10_000 })).toBe(false);
  });
});

describe('looking only at the paths that changed', () => {
  it('reparses just the edited file and reads no other', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60); k.write('b.ts', 'export function b() {}', 60);
    await k.service.refresh();
    k.write('a.ts', 'export function a2() {}');
    await k.service.refreshPaths(['a.ts']);
    expect(k.parse).toHaveBeenCalledTimes(3);
    expect(k.readsOf('a.ts')).toBe(2);
    expect(k.readsOf('b.ts')).toBe(1);
    expect((await k.service.search('a2'))[0]?.name).toBe('a2');
    expect(k.store.rows.find(row => row.path === 'a.ts')?.symbols[0]?.name).toBe('a2');
  });

  it('adds a new file, removes a deleted one and forgets nothing else', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60); k.write('b.ts', 'export function b() {}', 60);
    await k.service.refresh();
    k.write('c.ts', 'export function c() {}'); unlinkSync(join(k.root, 'b.ts'));
    await k.service.refreshPaths(['c.ts', 'b.ts']);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts', 'c.ts']);
    expect(k.service.status()).toMatchObject({ files: 2, symbols: 2, state: 'ready' });
  });

  it('does not index a path the ignore rules exclude', async () => {
    const k = kit();
    k.write('.gitignore', 'secret.ts\n'); k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('secret.ts', 'export function secret() {}');
    await k.service.refreshPaths(['secret.ts']);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts']);
  });

  it('drops a file that an ignore rule now excludes', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('.gitignore', 'a.ts\n');
    await k.service.refreshPaths(['a.ts']);
    expect(k.store.rows).toEqual([]);
  });

  it('sends a folder that appeared to a full pass, and forgets the files of a folder that went', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('lib/inner/b.ts', 'export function b() {}'); k.write('lib/c.ts', 'export function c() {}');
    await k.service.refreshPaths(['lib']);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts', 'lib/c.ts', 'lib/inner/b.ts']);
    rmSync(join(k.root, 'lib'), { recursive: true });
    await k.service.refreshPaths(['lib']);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts']);
  });

  it('ignores a file of another kind', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('notes.txt', 'hello');
    await k.service.refreshPaths(['notes.txt']);
    expect(k.readsOf('notes.txt')).toBe(0);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts']);
  });

  it('does a full pass when nothing has been indexed yet', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}'); k.write('b.ts', 'export function b() {}');
    await k.service.refreshPaths(['a.ts']);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('keeps a full pass that was asked for after a pass over some paths', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('b.ts', 'export function b() {}');
    const paths = k.service.refreshPaths(['a.ts']);
    const full = k.service.refresh();
    await Promise.all([paths, full]);
    expect(k.store.rows.map(row => row.path)).toEqual(['a.ts', 'b.ts']);
  });

  it('follows an edit that a search finds out of date, without a full pass', async () => {
    const k = kit();
    k.write('a.ts', 'export function alpha() { return 1; }', 60); k.write('b.ts', 'export function beta() { return 2; }', 60);
    await k.service.search('alpha');
    k.write('a.ts', 'export function alpha() { return 3; }');
    const found = await k.service.search('alpha');
    expect(found).toHaveLength(1);
    expect((await k.service.source(found[0]!.id)).source).toContain('return 3');
    expect(k.readsOf('b.ts')).toBeLessThanOrEqual(1);
  });

  it('answers an outline for a file it has not been told about', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    await k.service.refresh();
    k.write('new.ts', 'export function fresh() {}');
    expect((await k.service.outline('new.ts')).map(symbol => symbol.name)).toEqual(['fresh']);
    expect(await k.service.outline('./a.ts')).toHaveLength(1);
    expect(await k.service.outline('../outside.ts')).toEqual([]);
    expect(await k.service.outline('/etc/passwd.ts')).toEqual([]);
  });
});

describe('a live watcher', () => {
  it('follows a new file and an edit by looking at those paths alone', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    k.service.watch();
    await k.service.refresh();
    expect(k.service.status()).toMatchObject({ files: 1, total: 1 });
    k.write('b.ts', 'export function b() {}');
    await vi.waitFor(() => expect(k.service.status().files).toBe(2), { timeout: 5000 });
    // A full pass would have counted the project's files again.
    expect(k.service.status().total).toBe(1);
    expect(k.readsOf('a.ts')).toBe(1);
    k.write('b.ts', 'export function b2() {}');
    await vi.waitFor(() => expect(k.store.rows.find(row => row.path === 'b.ts')?.symbols[0]?.name).toBe('b2'), { timeout: 5000 });
  });

  it('checks everything again when an ignore file changes', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60); k.write('b.ts', 'export function b() {}', 60);
    k.service.watch();
    await k.service.refresh();
    k.write('.gitignore', 'b.ts\n');
    await vi.waitFor(() => expect(k.service.status().files).toBe(1), { timeout: 5000 });
  });

  it('is not woken by changes to hidden or generated folders', async () => {
    const k = kit();
    k.write('a.ts', 'export function a() {}', 60);
    k.service.watch();
    await k.service.refresh();
    const before = k.parse.mock.calls.length;
    k.write('.git/objects/x.ts', 'export function x() {}'); k.write('node_modules/p/x.ts', 'export function y() {}');
    await new Promise(resolve => setTimeout(resolve, 700));
    expect(k.parse.mock.calls.length).toBe(before);
    expect(k.service.status().files).toBe(1);
  });
});

describe('what a change event means', () => {
  it.each([
    ['src/a.ts', 'path'], ['src\\a.ts', 'path'], ['./src', 'path'], ['lib', 'path'],
    ['.gitignore', 'rules'], ['packages/x/.gitignore', 'rules'], ['', 'rules'],
    ['.git/index', 'ignore'], ['src/.hidden/a.ts', 'ignore'], ['node_modules/p/i.js', 'ignore'], ['a/dist/b.js', 'ignore'], ['build/o.js', 'ignore'],
  ] as const)('%s is %s', (path, kind) => expect(classifyChange(path)).toBe(kind));
});

describe('ignore rules compiled once', () => {
  it('applies negation, directory-only and nested rules in order', async () => {
    const k = kit();
    k.write('.gitignore', '*.gen.ts\n!keep.gen.ts\nout/\n/top.ts\n');
    for (const path of ['a.gen.ts', 'keep.gen.ts', 'out/x.ts', 'top.ts', 'src/top.ts', 'src/out.ts', 'plain.ts', 'sub/y.ts', 'sub/skip.ts']) k.write(path, `export const v = 1;`);
    k.write('sub/.gitignore', 'skip.ts\n');
    await k.service.refresh();
    expect(k.store.rows.map(row => row.path)).toEqual(['keep.gen.ts', 'plain.ts', 'src/out.ts', 'src/top.ts', 'sub/y.ts']);
  });

  it('answers the same question the same way every time', () => {
    const k = kit();
    k.write('.gitignore', 'secret.ts\n'); k.write('secret.ts', 'x'); k.write('open.ts', 'x');
    const policy = new CodeIndexPolicy(k.workspace);
    expect([policy.allows('secret.ts'), policy.allows('secret.ts'), policy.allows('open.ts'), policy.allows('open.ts')]).toEqual([false, false, true, true]);
  });
});
