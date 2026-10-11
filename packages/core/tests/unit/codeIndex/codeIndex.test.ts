import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { Workspace } from '../../../src/workspace/Workspace.js';
import { parseCode } from '../../../src/services/codeIndex/parsing/typescript/tsParser.js';
import { parseInWorker } from '../../../src/services/codeIndex/parsing/parserWorker.js';
import { CodeIndexService } from '../../../src/services/codeIndex/indexing/CodeIndexService.js';
import { codeIndexEnabled, codeIndexFor, controlCodeIndex, syncCodeIndexSettings } from '../../../src/services/codeIndex/runtime.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';
import type { CodeIndexStore, IndexedFile } from '../../../src/services/codeIndex/types.js';
import { estimateTokens } from '../../../src/utils/tokens.js';

class MemoryStore implements CodeIndexStore {
  rows: IndexedFile[] = [];
  files() { return structuredClone(this.rows); }
  replace(rows: IndexedFile[]) { this.rows = structuredClone(rows); }
  close() {}
}

const roots: string[] = [];
const services: CodeIndexService[] = [];
function directory() { const root = mkdtempSync(join(tmpdir(), 'flexcrew-index-')); roots.push(root); return root; }
function fixture() {
  const root = directory();
  const store = new MemoryStore();
  let enabled = true;
  const parse = vi.fn(async (file: string, source: string) => parseCode(ts, file, source));
  const openStore = vi.fn(() => store);
  const workspace = new Workspace(root);
  const service = new CodeIndexService({ workspace, openStore, enabled: () => enabled, parse });
  services.push(service);
  return { root, workspace, service, store, parse, openStore, enable: (value: boolean) => { enabled = value; } };
}

afterEach(async () => {
  await Promise.all(services.splice(0).map(service => service.stop()));
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('structural parser', () => {
  it.each(['ts', 'tsx', 'js', 'jsx', 'mts', 'mjs', 'cts', 'cjs'])('extracts source spans for %s', extension => {
    const source = '/* π 😀 */\nexport const greet = (name) => { return "hi " + name; };\nclass User { greet() { return 2; } }';
    const result = parseCode(ts, `file.${extension}`, source);
    const symbol = result.symbols.find(symbol => symbol.name === 'greet')!;
    expect(source.slice(symbol.start, symbol.end)).toBe('greet = (name) => { return "hi " + name; }');
    expect(result.symbols.some(symbol => symbol.qualifiedName === 'User.greet')).toBe(true);
    expect(symbol.line).toBe(2);
  });

  it('extracts types, imports, and JSX without executing source', () => {
    const result = parseCode(ts, 'ui.tsx', 'import { x } from "./x.js";\nexport interface Props { name: string }\nexport function View(p: Props) { return <div>{p.name}</div>; }');
    expect(result.imports).toEqual(['./x.js']);
    expect(result.symbols.map(symbol => symbol.name)).toEqual(['Props', 'View']);
  });

  it('runs the actual parser in an isolated worker', async () => {
    expect((await parseInWorker('test.ts', 'export async function load() { return 1; }')).symbols[0]?.name).toBe('load');
  });

  it('cancels a worker before starting it', async () => {
    const controller = new AbortController(); controller.abort();
    await expect(parseInWorker('a.js', '', controller.signal)).rejects.toBeDefined();
  });
});

describe('local code index', () => {
  it('does not open storage or parse when disabled', async () => {
    const f = fixture(); f.enable(false);
    writeFileSync(join(f.root, 'a.ts'), 'export function secret() {}');
    await f.service.refresh();
    expect(await f.service.search('secret')).toEqual([]);
    expect(await f.service.outline('a.ts')).toEqual([]);
    await expect(f.service.source('a.ts:secret:0')).rejects.toThrow('disabled');
    expect(f.openStore).not.toHaveBeenCalled(); expect(f.parse).not.toHaveBeenCalled();
  });

  it('indexes once, reparses edits, removes deleted files, and catches same-size changes', async () => {
    const f = fixture(); const path = join(f.root, 'a.ts');
    writeFileSync(path, 'export function one() { return 1; }');
    expect((await f.service.search('one'))[0]?.name).toBe('one');
    await f.service.search('one'); expect(f.parse).toHaveBeenCalledTimes(1);
    writeFileSync(path, 'export function two() { return 2; }');
    expect(await f.service.search('one')).toEqual([]);
    const symbol = (await f.service.search('two'))[0]!;
    expect((await f.service.source(symbol.id)).source).toContain('return 2');
    expect(f.parse).toHaveBeenCalledTimes(2);
    rmSync(path);
    expect(await f.service.search('two')).toEqual([]);
    expect(f.service.status().files).toBe(0);
  });

  it('reconciles edits made while disabled before serving results again', async () => {
    const f = fixture(); const path = join(f.root, 'a.js');
    writeFileSync(path, 'function oldName() {}'); await f.service.refresh();
    f.enable(false); await f.service.stop();
    writeFileSync(path, 'function newName() {}'); f.enable(true);
    expect(await f.service.search('oldName')).toEqual([]);
    expect((await f.service.search('newName'))[0]?.name).toBe('newName');
  });

  it('honors root/nested ignores, scope, and symlinks', async () => {
    const f = fixture(); const outside = directory();
    writeFileSync(join(outside, 'secret.ts'), 'function secret() {}');
    writeFileSync(join(f.root, '.gitignore'), 'ignored.ts\n');
    writeFileSync(join(f.root, 'ignored.ts'), 'function secret() {}');
    mkdirSync(join(f.root, 'nested'));
    writeFileSync(join(f.root, 'nested', '.gitignore'), 'private.ts\n');
    writeFileSync(join(f.root, 'nested', 'private.ts'), 'function secret() {}');
    symlinkSync(join(outside, 'secret.ts'), join(f.root, 'linked.ts'));
    writeFileSync(join(f.root, 'public.ts'), 'function publicCode() {}');
    expect(await f.service.search('secret')).toEqual([]);
    expect(f.store.rows.map(row => row.path)).toEqual(['public.ts']);
    expect(await f.service.outline('../secret.ts')).toEqual([]);
  });

  it('honors a .gitignore added after indexing', async () => {
    const f = fixture(); writeFileSync(join(f.root, 'a.ts'), 'function hidden() {}');
    await f.service.refresh(); writeFileSync(join(f.root, '.gitignore'), 'a.ts\n');
    expect(await f.service.search('hidden')).toEqual([]);
  });

  it('honors rooted ignore rules and ignored ancestor directories', async () => {
    const f = fixture();
    writeFileSync(join(f.root, '.gitignore'), '/private.ts\n/generated/\n');
    writeFileSync(join(f.root, 'private.ts'), 'function privateCode() {}');
    mkdirSync(join(f.root, 'generated'));
    writeFileSync(join(f.root, 'generated', 'code.ts'), 'function generatedCode() {}');
    mkdirSync(join(f.root, 'src'));
    writeFileSync(join(f.root, 'src', 'private.ts'), 'function allowedNestedCode() {}');
    expect(await f.service.search('privateCode')).toEqual([]);
    expect(await f.service.search('generatedCode')).toEqual([]);
    expect((await f.service.search('allowedNestedCode'))[0]?.name).toBe('allowedNestedCode');
  });

  it('isolates two worktree roots with identical relative paths', async () => {
    const a = fixture(); const b = fixture();
    writeFileSync(join(a.root, 'same.ts'), 'function firstBranch() {}');
    writeFileSync(join(b.root, 'same.ts'), 'function secondBranch() {}');
    expect(await a.service.search('secondBranch')).toEqual([]);
    expect(await b.service.search('firstBranch')).toEqual([]);
  });

  it('distinguishes identical method names and rejects invalidated ids', async () => {
    const f = fixture(); const path = join(f.root, 'a.ts');
    writeFileSync(path, 'class A { run() { return 1; } }\nclass B { run() { return 2; } }');
    const symbols = await f.service.search('run');
    expect(new Set(symbols.map(symbol => symbol.id)).size).toBe(2);
    writeFileSync(path, '// shifted\nclass A { run() { return 3; } }');
    await expect(f.service.source(symbols[0]!.id)).rejects.toThrow('no longer exists');
  });

  it('shares concurrent refreshes and fails visibly when storage is unavailable', async () => {
    const f = fixture(); writeFileSync(join(f.root, 'a.ts'), 'function once() {}');
    await Promise.all([f.service.refresh(), f.service.refresh()]); expect(f.parse).toHaveBeenCalledTimes(1);
    const broken = new CodeIndexService({ workspace: f.workspace, enabled: () => true, openStore: () => { throw new Error('SQLite unavailable'); } });
    await expect(broken.refresh()).rejects.toThrow('SQLite unavailable');
    expect(broken.status().state).toBe('error');
  });

  it('checks live source even when an OS event has not arrived yet', async () => {
    const f = fixture(); const file = join(f.root, 'a.ts');
    writeFileSync(file, 'export function before() { return 1; }');
    f.service.watch();
    const old = (await f.service.search('before'))[0]!;
    writeFileSync(file, 'export function after() { return 2; }');
    await expect(f.service.source(old.id)).rejects.toThrow(/Source changed|no longer exists/);
    expect((await f.service.search('after'))[0]?.name).toBe('after');
    expect(await f.service.search('before')).toEqual([]);
  });

  it('bundles supporting types within a measured token budget', async () => {
    const f = fixture();
    writeFileSync(join(f.root, 'a.ts'), 'export interface User { name: string }\nexport function greet(user: User) { return user.name; }');
    writeFileSync(join(f.root, 'a.test.ts'), 'export const testFixture = true;');
    const symbol = (await f.service.search('greet'))[0]!;
    const bundle = await f.service.context(symbol.id, 1000);
    expect(bundle).toContain('interface User');
    expect(JSON.parse(bundle).testCandidates).toEqual(['a.test.ts']);
    expect(estimateTokens(bundle, 'openai')).toBeLessThanOrEqual(1000);
    writeFileSync(join(f.root, 'big.ts'), `export function big() { return '${'long text '.repeat(1000)}'; }`);
    const big = (await f.service.search('big'))[0]!;
    expect(JSON.parse(await f.service.context(big.id, 256)).exceedsBudget).toBe(true);
  });

  it('cancels an in-flight build before publishing metadata', async () => {
    const f = fixture();
    writeFileSync(join(f.root, 'a.ts'), 'export function cancelled() {}');
    let release!: () => void;
    f.parse.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ symbols: [], imports: [] }); }));
    const pending = f.service.refresh();
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    f.enable(false);
    const stopping = f.service.stop();
    release();
    await expect(pending).rejects.toBeDefined();
    await stopping;
    expect(f.store.rows).toEqual([]);
  });

  it('persists opt-in/off per project without opening SQLite while off', async () => {
    vi.stubEnv('FLEXCREW_HOME', directory());
    const ws = new Workspace(directory());
    expect(codeIndexEnabled(ws)).toBe(false);
    await controlCodeIndex(ws, 'disable');
    expect(codeIndexFor(ws).status().state).toBe('disabled');
    expect(codeIndexEnabled(new Workspace(ws.root))).toBe(false);
    await controlCodeIndex(ws, 'delete');
  });

  it('stores a global preference without requiring a workspace', () => {
    expect(preferencesSchema.parse({}).codeIndexEnabled).toBe(false);
    expect(preferencesSchema.parse({ codeIndexEnabled: true }).codeIndexEnabled).toBe(true);
  });

  it('lets new projects inherit global on while retaining project-specific pauses', async () => {
    vi.stubEnv('FLEXCREW_HOME', directory());
    vi.stubEnv('FLEXCREW_CODE_INDEX_ENABLED', 'true');
    const first = new Workspace(directory()); const second = new Workspace(directory());
    expect(codeIndexEnabled(first)).toBe(true);
    expect(codeIndexEnabled(second)).toBe(true);
    const paused = await controlCodeIndex(first, 'disable');
    expect(paused).toMatchObject({ enabled: false, globalEnabled: true, projectEnabled: false });
    expect(codeIndexEnabled(second)).toBe(true);
    vi.stubEnv('FLEXCREW_CODE_INDEX_ENABLED', 'false');
    await syncCodeIndexSettings();
    expect(codeIndexEnabled(first)).toBe(false);
    expect(codeIndexEnabled(second)).toBe(false);
  });

  it('never lets project enable override global off', async () => {
    vi.stubEnv('FLEXCREW_HOME', directory());
    vi.stubEnv('FLEXCREW_CODE_INDEX_ENABLED', 'false');
    const ws = new Workspace(directory());
    const result = await controlCodeIndex(ws, 'enable');
    expect(result).toMatchObject({ enabled: false, globalEnabled: false, projectEnabled: true, state: 'disabled' });
    await controlCodeIndex(ws, 'delete');
  });

  it('stops live index resources after the global preference is turned off', async () => {
    vi.stubEnv('FLEXCREW_HOME', directory());
    vi.stubEnv('FLEXCREW_CODE_INDEX_ENABLED', 'true');
    const index = codeIndexFor(new Workspace(directory()));
    services.push(index);
    const stop = vi.spyOn(index, 'stop');
    vi.stubEnv('FLEXCREW_CODE_INDEX_ENABLED', 'false');
    await syncCodeIndexSettings();
    expect(stop).toHaveBeenCalled();
    expect(index.status().state).toBe('disabled');
    stop.mockRestore();
  });
});
