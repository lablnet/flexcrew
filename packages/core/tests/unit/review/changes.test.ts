import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { CHANGE_LIMITS, countLineChanges, gitChanges, revertFileChange, sessionChanges, snapshotChanges } from '../../../src/services/review/changes.js';
import type { EditSnapshot } from '../../../src/services/agent/editSnapshotStore.js';

const hasGit = spawnSync('git', ['--version']).status === 0;
const posix = process.platform !== 'win32';
const run = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  if (result.status !== 0) throw new Error(result.stderr);
  return result.stdout.trim();
};
const snapshot = (createdAt: string, files: Record<string, string>, missingFiles: string[] = []): EditSnapshot =>
  ({ id: createdAt, label: 'edit', createdAt, files, missingFiles });

describe('countLineChanges', () => {
  it('counts added and removed lines', () => {
    expect(countLineChanges('a\nb\nc', 'a\nb\nc')).toEqual({ additions: 0, deletions: 0 });
    expect(countLineChanges('a\nb\nc', 'a\nX\nc')).toEqual({ additions: 1, deletions: 1 });
    expect(countLineChanges('a\nb', 'a\nb\nc\nd')).toEqual({ additions: 2, deletions: 0 });
    expect(countLineChanges('a\nb\nc\nd', 'a\nd')).toEqual({ additions: 0, deletions: 2 });
    expect(countLineChanges('', 'one\ntwo')).toEqual({ additions: 2, deletions: 0 });
    expect(countLineChanges('one\ntwo', '')).toEqual({ additions: 0, deletions: 2 });
    expect(countLineChanges('a\nb\nc\nd\ne', 'a\nc\nX\ne')).toEqual({ additions: 1, deletions: 2 });
  });
});

describe('changes', () => {
  let base: string;
  let root: string;
  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-changes-')));
    root = path.join(base, 'project');
    fs.mkdirSync(path.join(root, 'src'), { recursive: true });
    fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'one\ntwo\nthree\n');
    fs.writeFileSync(path.join(root, 'keep.txt'), 'same\n');
    fs.writeFileSync(path.join(root, 'gone.txt'), 'bye\n');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  const edit = () => {
    fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'one\nTWO\nthree\nfour\n');
    fs.writeFileSync(path.join(root, 'new.txt'), 'hello\n');
    fs.rmSync(path.join(root, 'gone.txt'));
  };
  const expectEdits = (files: ReturnType<typeof snapshotChanges>['files']) => {
    expect(files.map(f => [f.path, f.status, f.additions, f.deletions])).toEqual([
      ['gone.txt', 'deleted', 0, 1],
      ['new.txt', 'added', 1, 0],
      ['src/a.txt', 'modified', 2, 1],
    ]);
    const modified = files.find(f => f.path === 'src/a.txt')!;
    expect(modified.before).toBe('one\ntwo\nthree\n');
    expect(modified.after).toBe('one\nTWO\nthree\nfour\n');
    expect(files.find(f => f.path === 'new.txt')).toMatchObject({ before: null, after: 'hello\n' });
    expect(files.find(f => f.path === 'gone.txt')).toMatchObject({ before: 'bye\n', after: null, revision: '' });
  };

  describe.runIf(hasGit)('in a Git folder', () => {
    beforeEach(() => {
      run(root, 'init', '-q', '-b', 'main');
      fs.writeFileSync(path.join(root, '.gitignore'), 'ignored/\n');
      run(root, 'add', '.');
      run(root, 'commit', '-q', '-m', 'first');
    });

    it('is empty when nothing changed', () => {
      expect(gitChanges(root)).toEqual({ source: 'git', base: 'the last commit', files: [], moreFiles: 0 });
    });

    it('lists modified, added (untracked) and deleted files against the last commit', () => {
      edit();
      fs.mkdirSync(path.join(root, 'ignored'));
      fs.writeFileSync(path.join(root, 'ignored', 'x.txt'), 'not shown');
      const changes = gitChanges(root)!;
      expect(changes.source).toBe('git');
      expectEdits(changes.files);
    });

    it('measures a worktree chat against the commit it started from, including its commits', () => {
      const start = run(root, 'rev-parse', 'HEAD');
      edit();
      run(root, 'add', '-A');
      run(root, 'commit', '-q', '-m', 'work in the chat');
      // Nothing uncommitted, so against HEAD there is nothing; against the base commit there is.
      expect(gitChanges(root)!.files).toEqual([]);
      const changes = gitChanges(root, start)!;
      expect(changes.base).toBe(`commit ${start.slice(0, 8)}`);
      expectEdits(changes.files);
    });

    it('shows only the chat\'s subfolder when it works in one', () => {
      edit();
      const changes = gitChanges(path.join(root, 'src'))!;
      expect(changes.files.map(f => f.path)).toEqual(['a.txt']);
    });

    it('does not load binary or oversized files', () => {
      fs.writeFileSync(path.join(root, 'image.bin'), Buffer.from([1, 0, 2, 3]));
      fs.writeFileSync(path.join(root, 'big.txt'), 'x'.repeat(CHANGE_LIMITS.fileBytes + 10));
      const files = gitChanges(root)!.files;
      expect(files.find(f => f.path === 'image.bin')).toMatchObject({ status: 'added', omitted: 'binary', before: null, after: null });
      expect(files.find(f => f.path === 'big.txt')).toMatchObject({ omitted: 'too-large', after: null });
    });

    it('returns null outside a repository or for an unknown base, so the caller falls back', () => {
      expect(gitChanges(base)).toBeNull();
      expect(gitChanges(root, 'deadbeefdeadbeef')).toBeNull();
      expect(sessionChanges({ folder: base, snapshots: () => [] }).source).toBe('snapshots');
      edit();
      expect(sessionChanges({ folder: root, snapshots: () => { throw new Error('not needed'); } }).source).toBe('git');
    });
  });

  describe('without Git (edit snapshots)', () => {
    it('compares the oldest recorded contents of each file with the disk', () => {
      const snapshots = [
        snapshot('2026-11-25T10:00:00Z', { 'src/a.txt': 'one\ntwo\nthree\n', 'gone.txt': 'bye\n' }, ['new.txt']),
        // A later snapshot of the same file is an intermediate state, not the original.
        snapshot('2026-11-25T10:05:00Z', { 'src/a.txt': 'one\nINTERMEDIATE\nthree\n' }),
      ];
      edit();
      const changes = snapshotChanges(root, [snapshots[1]!, snapshots[0]!]);
      expect(changes.source).toBe('snapshots');
      expect(changes.base).toBe('the start of this chat');
      expectEdits(changes.files);
    });

    it('leaves out files that are back to how they were, and never looks outside the folder', () => {
      fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
      const changes = snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', { 'keep.txt': 'same\n', '../outside.txt': 'other', '/etc/hosts': 'x' }, ['never-made.txt'])]);
      expect(changes.files).toEqual([]);
    });

    it('understands older snapshots that marked a missing file with empty contents', () => {
      fs.writeFileSync(path.join(root, 'made.txt'), 'new file\n');
      const legacy = { id: '1', label: 'x', createdAt: '2026-11-25T10:00:00Z', files: { 'made.txt': '' } } as EditSnapshot;
      expect(snapshotChanges(root, [legacy]).files).toMatchObject([{ path: 'made.txt', status: 'added', before: null }]);
    });

    it('caps the number of files and says how many were left out', () => {
      const files: Record<string, string> = {};
      for (let i = 0; i < CHANGE_LIMITS.files + 5; i += 1) {
        files[`f${i}.txt`] = 'before';
        fs.writeFileSync(path.join(root, `f${i}.txt`), 'after');
      }
      const changes = snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', files)]);
      expect(changes.files).toHaveLength(CHANGE_LIMITS.files);
      expect(changes.moreFiles).toBe(5);
    });
  });

  describe('revertFileChange', () => {
    const changesNow = () => snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', { 'src/a.txt': 'one\ntwo\nthree\n', 'gone.txt': 'bye\n' }, ['new.txt'])]).files;
    const change = (file: string) => changesNow().find(f => f.path === file)!;

    it('restores a modified file, removes an added one and brings back a deleted one', () => {
      edit();
      expect(revertFileChange(root, change('src/a.txt'))).toEqual({ status: 'reverted' });
      expect(fs.readFileSync(path.join(root, 'src', 'a.txt'), 'utf8')).toBe('one\ntwo\nthree\n');
      expect(revertFileChange(root, change('new.txt'))).toEqual({ status: 'reverted' });
      expect(fs.existsSync(path.join(root, 'new.txt'))).toBe(false);
      expect(revertFileChange(root, change('gone.txt'))).toEqual({ status: 'reverted' });
      expect(fs.readFileSync(path.join(root, 'gone.txt'), 'utf8')).toBe('bye\n');
      expect(changesNow()).toEqual([]);
    });

    it('refuses when the file changed after it was shown', () => {
      edit();
      const shown = change('src/a.txt');
      fs.writeFileSync(path.join(root, 'src', 'a.txt'), 'the user kept working\n');
      expect(revertFileChange(root, shown)).toEqual({ status: 'stale' });
      expect(fs.readFileSync(path.join(root, 'src', 'a.txt'), 'utf8')).toBe('the user kept working\n');
      // A deleted file that reappeared is stale too.
      const deleted = change('gone.txt');
      fs.writeFileSync(path.join(root, 'gone.txt'), 'recreated');
      expect(revertFileChange(root, deleted)).toEqual({ status: 'stale' });
      expect(fs.readFileSync(path.join(root, 'gone.txt'), 'utf8')).toBe('recreated');
    });

    it('never writes outside the chat folder', () => {
      fs.writeFileSync(path.join(base, 'outside.txt'), 'secret');
      for (const bad of ['../outside.txt', path.join(base, 'outside.txt'), '', 'a\0b']) {
        expect(() => revertFileChange(root, { path: bad, before: 'x', revision: '' })).toThrow();
      }
      expect(fs.readFileSync(path.join(base, 'outside.txt'), 'utf8')).toBe('secret');
      expect(() => revertFileChange(root, { path: 'src', before: 'x', revision: '' })).toThrow(/regular files/);
      expect(() => revertFileChange(root, { path: 'big.bin', before: null, revision: '', omitted: 'binary' })).toThrow(/not shown/);
    });

    it.runIf(posix)('does not follow a symlinked folder out of the chat folder', () => {
      const outside = path.join(base, 'elsewhere');
      fs.mkdirSync(outside);
      fs.symlinkSync(outside, path.join(root, 'link'));
      expect(() => revertFileChange(root, { path: 'link/planted.txt', before: 'x', revision: '' })).toThrow(/outside/);
      expect(fs.existsSync(path.join(outside, 'planted.txt'))).toBe(false);
    });

    it.runIf(posix)('keeps the file mode', () => {
      fs.writeFileSync(path.join(root, 'run.sh'), '#!/bin/sh\necho changed\n', { mode: 0o755 });
      const shown = snapshotChanges(root, [snapshot('2026-11-25T10:00:00Z', { 'run.sh': '#!/bin/sh\n' })]).files[0]!;
      revertFileChange(root, shown);
      expect(fs.statSync(path.join(root, 'run.sh')).mode & 0o777).toBe(0o755);
    });
  });
});
