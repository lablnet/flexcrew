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
});