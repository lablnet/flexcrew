import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { MAX_EDITABLE_BYTES, openWorkspaceFile, saveWorkspaceFile, type EditableFileScope } from '../../../src/services/workspace/fileEditing.js';
import { remoteRepoAccess } from '../../../src/services/remote/repoAccess.js';
import type { SyncRemoteRun } from '../../../src/services/remote/remoteIo.js';

const posix = process.platform !== 'win32';
/** A local shell stands in for the machine: the same command lines, run for real. */
const localShell: SyncRemoteRun = (command, input) => {
  const result = spawnSync('sh', ['-c', command], { input, maxBuffer: 30_000_000 });
  return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
};
const access = remoteRepoAccess(localShell);

describe.runIf(posix)('the file pane on a folder on a remote machine', () => {
  let base: string;
  let root: string;
  let scope: EditableFileScope;
  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-remote-edit-')));
    root = path.join(base, 'project');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'a.ts'), 'export const a = 1;\n');
    scope = { roots: [root] };
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  it('opens a file with its revision and saves an edit atomically, keeping the mode', () => {
    fs.chmodSync(path.join(root, 'src', 'a.ts'), 0o755);
    const opened = openWorkspaceFile(scope, 'src/a.ts', undefined, access);
    expect(opened).toMatchObject({ fullPath: path.join(root, 'src', 'a.ts'), content: 'export const a = 1;\n', readOnlyReason: undefined });
    expect(opened.revision.hash).toMatch(/^[0-9a-f]{64}$/);
    const saved = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'export const a = 2;\n', baseRevision: opened.revision }, access);
    expect(saved.status).toBe('saved');
    expect(fs.readFileSync(opened.fullPath, 'utf8')).toBe('export const a = 2;\n');
    expect(fs.statSync(opened.fullPath).mode & 0o777).toBe(0o755);
    expect(fs.readdirSync(path.join(root, 'src'))).toEqual(['a.ts']);
  });

  it('refuses a save over a change made meanwhile unless told to override, and never re-creates a deleted file', () => {
    const opened = openWorkspaceFile(scope, 'src/a.ts', undefined, access);
    fs.writeFileSync(opened.fullPath, 'changed elsewhere\n');
    const conflict = saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'mine\n', baseRevision: opened.revision }, access);
    expect(conflict).toMatchObject({ status: 'conflict', current: { content: 'changed elsewhere\n' } });
    expect(fs.readFileSync(opened.fullPath, 'utf8')).toBe('changed elsewhere\n');
    expect(saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'mine\n', baseRevision: opened.revision, override: true }, access).status).toBe('saved');
    fs.rmSync(opened.fullPath);
    expect(saveWorkspaceFile(scope, { filePath: opened.fullPath, content: 'back\n', baseRevision: opened.revision }, access)).toEqual({ status: 'conflict', current: null });
    expect(fs.existsSync(opened.fullPath)).toBe(false);
  });

  it('opens view-only: binary, too large, ignored, read-only and settings files', () => {
    fs.writeFileSync(path.join(root, 'blob.bin'), Buffer.from([1, 0, 2]));
    fs.writeFileSync(path.join(root, 'big.txt'), 'x'.repeat(MAX_EDITABLE_BYTES + 1));
    fs.mkdirSync(path.join(root, '.flexcrew'));
    fs.writeFileSync(path.join(root, '.flexcrew', 'launch.json'), '{}');
    fs.writeFileSync(path.join(root, 'ro.txt'), 'x');
    fs.chmodSync(path.join(root, 'ro.txt'), 0o444);
    const reason = (file: string, extra: Partial<EditableFileScope> = {}) => openWorkspaceFile({ roots: [root], ...extra }, file, undefined, access).readOnlyReason;
    expect(reason('blob.bin')).toMatch(/not a text file/);
    expect(reason('big.txt')).toMatch(/too large/);
    expect(reason('.flexcrew/launch.json')).toMatch(/settings/);
    expect(reason('src/a.ts', { isIgnored: () => true })).toMatch(/ignored/);
    // Running as root can write a mode-444 file; only assert the reason when it really is read-only.
    if (spawnSync('sh', ['-c', '[ -w ' + path.join(root, 'ro.txt') + ' ]']).status !== 0) expect(reason('ro.txt')).toMatch(/read-only/);
  });

  it('stays inside the folder, also through symlinks, and refuses directories', () => {
    fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
    fs.symlinkSync(path.join(base, 'outside.txt'), path.join(root, 'link.txt'));
    expect(() => openWorkspaceFile(scope, '../outside.txt', undefined, access)).toThrow(/outside/);
    expect(() => openWorkspaceFile(scope, path.join(base, 'outside.txt'), undefined, access)).toThrow(/outside/);
    expect(() => openWorkspaceFile(scope, 'link.txt', undefined, access)).toThrow(/outside/);
    expect(() => openWorkspaceFile(scope, 'src', undefined, access)).toThrow(/Only files/);
    expect(() => openWorkspaceFile(scope, 'nope.ts', undefined, access)).toThrow(/missing/);
    expect(() => saveWorkspaceFile(scope, { filePath: path.join(base, 'outside.txt'), content: 'x', baseRevision: openWorkspaceFile(scope, 'src/a.ts', undefined, access).revision }, access)).toThrow();
    expect(fs.readFileSync(path.join(base, 'outside.txt'), 'utf8')).toBe('secret');
  });
});
