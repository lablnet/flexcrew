import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitChanges, revertFileChange, sessionChanges, snapshotChanges } from '../../../src/services/review/changes.js';
import { localRepoAccess, remoteRepoAccess } from '../../../src/services/review/repoAccess.js';
import type { SyncRemoteRun } from '../../../src/services/remote/remoteIo.js';
import type { EditSnapshot } from '../../../src/services/agent/editSnapshotStore.js';

const hasGit = spawnSync('git', ['--version']).status === 0;
const posix = process.platform !== 'win32';

/** A local shell stands in for the machine: the same command lines, run for real. */
const commands: string[] = [];
const localShell: SyncRemoteRun = (command, input) => {
  commands.push(command);
  const result = spawnSync('sh', ['-c', command], { input, env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
};
const access = remoteRepoAccess(localShell);
const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};
const snapshot = (createdAt: string, files: Record<string, string>, missingFiles: string[] = []): EditSnapshot => ({ id: createdAt, label: 'edit', createdAt, files, missingFiles });

describe.runIf(posix)('changes of a folder on a remote machine', () => {
  let base: string;
  let root: string;
  beforeEach(() => {
    commands.length = 0;
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-remote-changes-')));
    root = path.join(base, 'project');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'one\ntwo\nthree\n');
    fs.writeFileSync(path.join(root, 'gone.txt'), 'bye\n');
    fs.writeFileSync(path.join(root, 'keep.txt'), 'same\n');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));
  const edit = () => {
    fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'one\nTWO\nthree\nfour\n');
    fs.writeFileSync(path.join(root, 'new.txt'), 'hello\n');
    fs.rmSync(path.join(root, 'gone.txt'));
  };

  describe.runIf(hasGit)('with Git', () => {
    beforeEach(() => {
      git(root, 'init', '-q', '-b', 'main');
      git(root, 'add', '.');
      git(root, 'commit', '-q', '-m', 'first');
    });

    it('gives exactly what the local reader gives, through the machine\'s own git', () => {
      edit();
      const remote = gitChanges(root, undefined, access)!;
      expect(remote).toEqual(gitChanges(root, undefined, localRepoAccess));
      expect(remote.files.map(f => [f.path, f.status, f.additions, f.deletions])).toEqual([['gone.txt', 'deleted', 0, 1], ['new.txt', 'added', 1, 0], ['src/a.txt', 'modified', 2, 1]]);
      // Every path reaches the machine as one quoted word.
      expect(commands.filter(command => command.includes(root) && !command.includes(`'${root}`)).length).toBe(0);
    });

    it('measures against a base commit and only inside the chat\'s subfolder', () => {
      const first = git(root, 'rev-parse', 'HEAD');
      edit();
      git(root, 'add', '.');
      git(root, 'commit', '-q', '-m', 'second');
      expect(gitChanges(root, first, access)!.files).toHaveLength(3);
      expect(gitChanges(path.join(root, 'src'), first, access)!.files.map(f => f.path)).toEqual(['a.txt']);
      expect(gitChanges(root, 'deadbeef', access)).toBeNull();
    });

    it('does not load binary files and falls back to snapshots outside a repository', () => {
      fs.writeFileSync(path.join(root, 'blob.bin'), Buffer.from([1, 0, 2]));
      expect(gitChanges(root, undefined, access)!.files.find(f => f.path === 'blob.bin')).toMatchObject({ omitted: 'binary', before: null, after: null });
      const plain = fs.mkdtempSync(path.join(base, 'plain-'));
      fs.writeFileSync(path.join(plain, 'x.txt'), 'after');
      const result = sessionChanges({ folder: plain, access, snapshots: () => [snapshot('2026-11-25T10:00:00Z', { 'x.txt': 'before' })] });
      expect(result.source).toBe('snapshots');
      expect(result.files[0]).toMatchObject({ path: 'x.txt', status: 'modified', before: 'before', after: 'after' });
    });
  });

  describe('reverting', () => {
    const shown = () => snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', { 'src/a.txt': 'one\ntwo\nthree\n', 'gone.txt': 'bye\n' }, ['new.txt'])], access).files;
    const change = (file: string) => shown().find(f => f.path === file)!;

    it('restores, removes and brings back files on the machine', () => {
      edit();
      expect(revertFileChange(root, change('src/a.txt'), access)).toEqual({ status: 'reverted' });
      expect(fs.readFileSync(path.join(root, 'src', 'a.txt'), 'utf8')).toBe('one\ntwo\nthree\n');
      expect(revertFileChange(root, change('new.txt'), access)).toEqual({ status: 'reverted' });
      expect(fs.existsSync(path.join(root, 'new.txt'))).toBe(false);
      expect(revertFileChange(root, change('gone.txt'), access)).toEqual({ status: 'reverted' });
      expect(fs.readFileSync(path.join(root, 'gone.txt'), 'utf8')).toBe('bye\n');
      expect(shown()).toEqual([]);
      expect(fs.readdirSync(root).filter(name => name.startsWith('.flexcrew-'))).toEqual([]);
    });

    it('refuses a file that changed after it was shown and never leaves the folder', () => {
      edit();
      const before = change('src/a.txt');
      fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'kept working\n');
      expect(revertFileChange(root, before, access)).toEqual({ status: 'stale' });
      expect(fs.readFileSync(path.join(root, 'src', 'a.txt'), 'utf8')).toBe('kept working\n');
      fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
      for (const bad of ['../outside.txt', path.join(base, 'outside.txt'), '']) {
        expect(() => revertFileChange(root, { path: bad, before: 'x', revision: '' }, access)).toThrow();
      }
      expect(fs.readFileSync(path.join(base, 'outside.txt'), 'utf8')).toBe('secret');
      expect(() => revertFileChange(root, { path: 'src', before: 'x', revision: '' }, access)).toThrow(/regular files/);
    });

    it('does not follow a symlinked folder out of the chat folder, and keeps the file mode', () => {
      const outside = path.join(base, 'elsewhere');
      fs.mkdirSync(outside);
      fs.symlinkSync(outside, path.join(root, 'link'));
      expect(() => revertFileChange(root, { path: 'link/planted.txt', before: 'x', revision: '' }, access)).toThrow(/outside/);
      expect(fs.existsSync(path.join(outside, 'planted.txt'))).toBe(false);
      fs.writeFileSync(path.join(root, 'run.sh'), '#!/bin/sh\necho changed\n', { mode: 0o755 });
      const mode = snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', { 'run.sh': '#!/bin/sh\n' })], access).files[0]!;
      revertFileChange(root, mode, access);
      expect(fs.statSync(path.join(root, 'run.sh')).mode & 0o777).toBe(0o755);
    });
  });
});
