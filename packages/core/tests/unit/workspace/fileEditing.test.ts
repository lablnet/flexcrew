import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  MAX_EDITABLE_BYTES,
  isFileRevision,
  locateWorkspaceFile,
  openWorkspaceFile,
  saveWorkspaceFile,
  type EditableFileScope,
} from '../../../src/services/workspace/fileEditing.js';

const posix = process.platform !== 'win32';

describe('editing workspace files', () => {
  let base: string;
  let root: string;
  let outside: string;
  let scope: EditableFileScope;

  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-edit-')));
    root = path.join(base, 'project');
    outside = path.join(base, 'outside');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'const a = 1;\n');
    fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
    scope = { roots: [root] };
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  const file = (...parts: string[]) => path.join(root, ...parts);
  const read = (...parts: string[]) => fs.readFileSync(file(...parts), 'utf8');

  it('opens a file by relative or absolute path with a revision', () => {
    const relative = openWorkspaceFile(scope, 'src/a.ts');
    const absolute = openWorkspaceFile(scope, file('src', 'a.ts'));
    expect(relative).toMatchObject({ fullPath: file('src', 'a.ts'), content: 'const a = 1;\n', readOnlyReason: undefined });
    expect(absolute.revision).toEqual(relative.revision);
    expect(isFileRevision(relative.revision)).toBe(true);
  });

  it('saves an edit based on the current revision and returns the new one', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    const result = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'const a = 2;\n', baseRevision: opened.revision });
    expect(result.status).toBe('saved');
    expect(read('src', 'a.ts')).toBe('const a = 2;\n');
    // The returned revision is what the next save must be based on.
    const again = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'const a = 3;\n', baseRevision: (result as any).revision });
    expect(again.status).toBe('saved');
    expect(read('src', 'a.ts')).toBe('const a = 3;\n');
    expect(fs.readdirSync(file('src'))).toEqual(['a.ts']);
  });

  it('refuses a save when the file changed on disk, and writes nothing', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    fs.writeFileSync(file('src', 'a.ts'), 'changed by the agent\n');
    const result = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'mine\n', baseRevision: opened.revision });
    expect(result).toMatchObject({ status: 'conflict', current: { content: 'changed by the agent\n' } });
    expect(read('src', 'a.ts')).toBe('changed by the agent\n');
  });

  it('Override keeps the user\'s text; Discard is reopening', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    fs.writeFileSync(file('src', 'a.ts'), 'changed by the agent\n');
    const result = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'mine\n', baseRevision: opened.revision, override: true });
    expect(result.status).toBe('saved');
    expect(read('src', 'a.ts')).toBe('mine\n');
  });

  it('a touched file with the same contents is not a conflict', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    const later = new Date(Date.now() + 5000);
    fs.utimesSync(file('src', 'a.ts'), later, later);
    expect(saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'new\n', baseRevision: opened.revision }).status).toBe('saved');
  });

  it('reports a deleted file as a conflict instead of re-creating it', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    fs.rmSync(file('src', 'a.ts'));
    expect(saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'x', baseRevision: opened.revision })).toEqual({ status: 'conflict', current: null });
    expect(fs.existsSync(file('src', 'a.ts'))).toBe(false);
  });

  it('gives the previous contents to beforeWrite only when something is written', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    const seen: string[] = [];
    const beforeWrite = (_p: string, previous: string) => { seen.push(previous); };
    saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'const a = 1;\n', baseRevision: opened.revision, beforeWrite });
    expect(seen).toEqual([]);
    saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'x', baseRevision: opened.revision, beforeWrite });
    expect(seen).toEqual(['const a = 1;\n']);
    fs.writeFileSync(file('src', 'a.ts'), 'other');
    saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'y', baseRevision: opened.revision, beforeWrite });
    expect(seen).toHaveLength(1);
  });

  it('refuses paths outside the workspace, including through .. and absolute paths', () => {
    for (const bad of ['../outside/secret.txt', path.join(outside, 'secret.txt'), '/etc/passwd', '', 42, 'a\0b', 'x'.repeat(5000)]) {
      expect(() => openWorkspaceFile(scope, bad)).toThrow();
    }
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    expect(() => saveWorkspaceFile(scope, { filePath: path.join(outside, 'secret.txt'), content: 'x', baseRevision: opened.revision })).toThrow(/outside/);
    expect(() => saveWorkspaceFile(scope, { filePath: path.join(outside, 'new.txt'), content: 'x', baseRevision: opened.revision })).toThrow(/outside/);
    expect(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8')).toBe('secret');
    expect(fs.existsSync(path.join(outside, 'new.txt'))).toBe(false);
  });

  it.runIf(posix)('refuses a symlink that leaves the workspace', () => {
    fs.symlinkSync(path.join(outside, 'secret.txt'), file('link.txt'));
    fs.symlinkSync(outside, file('linkdir'));
    expect(() => openWorkspaceFile(scope, 'link.txt')).toThrow(/outside/);
    expect(() => openWorkspaceFile(scope, 'linkdir/secret.txt')).toThrow(/outside/);
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    expect(() => saveWorkspaceFile(scope, { filePath: file('link.txt'), content: 'x', baseRevision: opened.revision })).toThrow(/outside/);
    expect(fs.readFileSync(path.join(outside, 'secret.txt'), 'utf8')).toBe('secret');
  });

  it.runIf(posix)('follows a symlink that stays inside the workspace', () => {
    fs.symlinkSync(file('src', 'a.ts'), file('alias.ts'));
    expect(openWorkspaceFile(scope, 'alias.ts').fullPath).toBe(file('src', 'a.ts'));
  });

  it('refuses directories, blocked paths and a filesystem root as workspace', () => {
    expect(() => openWorkspaceFile(scope, 'src')).toThrow(/Only files/);
    const blocked: EditableFileScope = { roots: [root], isBlocked: p => (p.endsWith('a.ts') ? 'This file is ignored.' : undefined) };
    expect(() => openWorkspaceFile(blocked, 'src/a.ts')).toThrow('This file is ignored.');
    expect(() => saveWorkspaceFile(blocked, { filePath: file('src', 'a.ts'), content: 'x', baseRevision: openWorkspaceFile(scope, 'src/a.ts').revision })).toThrow('This file is ignored.');
    expect(() => locateWorkspaceFile({ roots: [path.parse(root).root] }, file('src', 'a.ts'))).toThrow(/outside/);
    expect(() => locateWorkspaceFile({ roots: [path.join(base, 'gone')] }, 'a.ts')).toThrow();
  });

  it('keeps FlexCrew settings, binary and oversized files view-only', () => {
    fs.mkdirSync(file('.flexcrew'));
    fs.writeFileSync(file('.flexcrew', 'mcp.json'), '{}');
    fs.writeFileSync(file('image.bin'), Buffer.from([1, 0, 2]));
    fs.writeFileSync(file('big.txt'), 'x'.repeat(MAX_EDITABLE_BYTES + 1));

    const settings = openWorkspaceFile(scope, '.flexcrew/mcp.json');
    expect(settings.readOnlyReason).toMatch(/view-only/);
    // On a disk that ignores case the same file can be named in other letters.
    if (fs.existsSync(file('.FLEXCREW', 'mcp.json'))) expect(openWorkspaceFile(scope, '.FLEXCREW/mcp.json').readOnlyReason).toMatch(/view-only/);
    expect(openWorkspaceFile(scope, 'image.bin').readOnlyReason).toMatch(/not a text file/);
    expect(openWorkspaceFile(scope, 'big.txt').readOnlyReason).toMatch(/too large/);
    expect(() => saveWorkspaceFile(scope, { filePath: settings.fullPath, content: '{"x":1}', baseRevision: settings.revision })).toThrow(/view-only/);
    expect(read('.flexcrew', 'mcp.json')).toBe('{}');
  });

  it('opens ignored files view-only and never writes them', () => {
    fs.writeFileSync(file('.env'), 'KEY=1');
    const ignoring: EditableFileScope = { roots: [root], isIgnored: p => p.endsWith('.env') };
    const opened = openWorkspaceFile(ignoring, '.env');
    expect(opened.content).toBe('KEY=1');
    expect(opened.readOnlyReason).toMatch(/ignored/);
    expect(() => saveWorkspaceFile(ignoring, { filePath: opened.fullPath, content: 'KEY=2', baseRevision: opened.revision })).toThrow(/ignored/);
    expect(read('.env')).toBe('KEY=1');
  });

  it('validates the save request', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts');
    const base = { filePath: opened.fullPath, content: 'x', baseRevision: opened.revision };
    expect(() => saveWorkspaceFile(scope, { ...base, content: 42 })).toThrow(/Invalid file contents/);
    expect(() => saveWorkspaceFile(scope, { ...base, content: 'x'.repeat(MAX_EDITABLE_BYTES + 1) })).toThrow(/too large/);
    expect(() => saveWorkspaceFile(scope, { ...base, content: 'a\0b' })).toThrow(/null/);
    for (const revision of [undefined, null, {}, { mtimeMs: 1, hash: 'short' }, { mtimeMs: 'x', hash: 'a'.repeat(64) }, { mtimeMs: NaN, hash: 'a'.repeat(64) }]) {
      expect(() => saveWorkspaceFile(scope, { ...base, baseRevision: revision })).toThrow(/Invalid file revision/);
    }
    expect(read('src', 'a.ts')).toBe('const a = 1;\n');
  });

  it.runIf(posix)('keeps the file mode and refuses a file that is read-only on disk', () => {
    fs.writeFileSync(file('run.sh'), '#!/bin/sh\n', { mode: 0o755 });
    const script = openWorkspaceFile(scope, 'run.sh');
    saveWorkspaceFile(scope, { filePath: script.fullPath, content: '#!/bin/sh\necho hi\n', baseRevision: script.revision });
    expect(fs.statSync(file('run.sh')).mode & 0o777).toBe(0o755);

    fs.chmodSync(file('src', 'a.ts'), 0o444);
    const locked = openWorkspaceFile(scope, 'src/a.ts');
    // Root ignores file permissions, so the check only means something for ordinary users.
    if (process.getuid?.() !== 0) {
      expect(locked.readOnlyReason).toMatch(/read-only/);
      expect(() => saveWorkspaceFile(scope, { filePath: locked.fullPath, content: 'x', baseRevision: locked.revision })).toThrow(/read-only/);
    }
  });
});
