import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { FilenameSearchAdapter, SymbolSearchAdapter } from '../../../src/tools/search/adapters/filename.js';

describe('FilenameSearchAdapter', () => {
  let tmpDir: string;
  const adapter = new FilenameSearchAdapter();

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-fsearch-'));
    fs.mkdirSync(path.join(tmpDir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'src', 'UserService.ts'), 'export class UserService {}');
    fs.writeFileSync(path.join(tmpDir, 'README.md'), '# docs');
    fs.mkdirSync(path.join(tmpDir, 'node_modules'), { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'node_modules', 'hidden.js'), 'skip me');
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('is always available', async () => {
    expect(await adapter.isAvailable()).toBe(true);
  });

  it('finds files by path substring', async () => {
    const results = await adapter.search('UserService', tmpDir);
    expect(results.some(r => r.path.endsWith('UserService.ts'))).toBe(true);
  });

  it('skips ignored directories', async () => {
    const results = await adapter.search('hidden', tmpDir);
    expect(results.some(r => r.path.includes('node_modules'))).toBe(false);
  });
});

describe('SymbolSearchAdapter', () => {
  let tmpDir: string;
  const adapter = new SymbolSearchAdapter();

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-ssearch-'));
    fs.writeFileSync(
      path.join(tmpDir, 'math.ts'),
      'export function add(a: number, b: number) {\n  return a + b;\n}\n',
      { encoding: 'utf-8' }
    );
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('finds exported function symbols', async () => {
    const results = await adapter.search('add', tmpDir, '*.ts');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].matchType).toBe('symbol');
    expect(results[0].content).toContain('add');
  });
});