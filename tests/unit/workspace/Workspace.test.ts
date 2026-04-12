import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Workspace } from '../../../src/workspace/Workspace.js';

describe('Workspace', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agentbuild-test-'));
    fs.writeFileSync(path.join(tmpDir, 'hello.ts'), 'export const x = 1;\n', { encoding: 'utf-8' });
    fs.mkdirSync(path.join(tmpDir, 'node_modules'));
    fs.writeFileSync(path.join(tmpDir, 'node_modules', 'pkg.js'), 'module.exports = {};\n', { encoding: 'utf-8' });
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('reads a project file relative to root', () => {
    const ws = new Workspace(tmpDir, false);
    const content = ws.readFile('hello.ts');
    expect(content).toContain('export const x = 1');
  });

  it('lists files while ignoring node_modules by default', () => {
    const ws = new Workspace(tmpDir, false);
    const files = ws.listFiles();
    expect(files.some(f => f.endsWith('hello.ts'))).toBe(true);
    expect(files.some(f => f.includes('node_modules'))).toBe(false);
  });

  it('resolves paths within the workspace root', () => {
    const ws = new Workspace(tmpDir, false);
    expect(ws.resolve('hello.ts')).toBe(path.join(tmpDir, 'hello.ts'));
  });

  it('writes and edits files with diff output', () => {
    const ws = new Workspace(tmpDir, false);
    const writeResult = ws.writeFile('new.ts', 'const a = 1;\n');
    expect(writeResult).toContain('[OK] Wrote new.ts');
    expect(fs.readFileSync(path.join(tmpDir, 'new.ts'), 'utf-8')).toContain('const a = 1');

    const editResult = ws.editFile('new.ts', 'const a = 1;', 'const a = 2;');
    expect(editResult).toContain('[OK] Edited new.ts');
    expect(ws.readFile('new.ts')).toContain('const a = 2');
  });

  it('returns errors for missing or ignored files', () => {
    const ws = new Workspace(tmpDir, false);
    expect(ws.readFile('missing.ts')).toContain('[ERROR] File not found');
    expect(ws.readFile('node_modules/pkg.js')).toContain('[ERROR] File is ignored');
    expect(ws.editFile('missing.ts', 'a', 'b')).toContain('[ERROR] File not found');
  });

  it('searches file contents', () => {
    const ws = new Workspace(tmpDir, false);
    const hits = ws.search('export const');
    expect(hits.some(h => h.includes('hello.ts'))).toBe(true);
  });

  it('respects custom gitignore patterns', () => {
    fs.writeFileSync(path.join(tmpDir, '.gitignore'), 'secret/\n', { encoding: 'utf-8' });
    fs.mkdirSync(path.join(tmpDir, 'secret'));
    fs.writeFileSync(path.join(tmpDir, 'secret', 'key.txt'), 'hidden', { encoding: 'utf-8' });

    const ws = new Workspace(tmpDir, true);
    expect(ws.isIgnored('secret/key.txt')).toBe(true);
    expect(ws.listFiles().some(f => f.includes('secret'))).toBe(false);
  });

  it('renders a directory tree', () => {
    const ws = new Workspace(tmpDir, false);
    const tree = ws.tree(2);
    expect(tree).toContain('hello.ts');
    expect(tree).not.toContain('node_modules');
  });

  it('truncates long reads with maxLines', () => {
    const lines = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n');
    fs.writeFileSync(path.join(tmpDir, 'long.txt'), lines, { encoding: 'utf-8' });
    const ws = new Workspace(tmpDir, false);
    const content = ws.readFile('long.txt', 3);
    expect(content).toContain('truncated');
    expect(content).toContain('line 0');
  });
});