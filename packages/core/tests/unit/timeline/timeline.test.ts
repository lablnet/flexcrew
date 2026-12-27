import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EditSnapshot } from '../../../src/services/agent/editSnapshotStore.js';
import { buildTimeline, filesAfterTurn, historyThroughTurn, turnChanges, type TimelineMessage } from '../../../src/services/timeline/timeline.js';
import { ForkError, createForkWorktree, safeRelative, uncommittedPaths } from '../../../src/services/timeline/fork.js';

const human = (id: string, text: string, at?: string): TimelineMessage => ({ getType: () => 'human', id, content: text, additional_kwargs: at ? { timestamp: at } : {} });
const ai = (text: string): TimelineMessage => ({ getType: () => 'ai', content: text });
const snap = (createdAt: string, files: Record<string, string>, missingFiles: string[] = []): EditSnapshot => ({ id: createdAt, label: 'edit', createdAt, files, missingFiles });
const T = (minute: number) => `2026-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`;

/** Three turns: 1 creates a.txt (v1) and edits b.txt; 2 edits a.txt to v2; 3 deletes b.txt. */
const messages = [human('m1', 'Create a and edit b\nmore', T(1)), ai('done'), human('m2', 'Change a', T(10)), ai('ok'), human('m3', 'Delete b', T(20)), ai('gone')];
const snapshots = [
  snap(T(2), { 'b.txt': 'b0' }, ['a.txt']),
  snap(T(3), { 'a.txt': 'a-half' }),
  snap(T(11), { 'a.txt': 'a1' }),
  snap(T(21), { 'b.txt': 'b1' }),
];
const current = (file: string) => ({ 'a.txt': 'a2' } as Record<string, string>)[file] ?? null;

describe('buildTimeline', () => {
  it('lists turns with the files each changed', () => {
    const rows = buildTimeline(messages, snapshots, { snapshotsDropped: false });
    expect(rows.map(row => [row.index, row.title, row.files, row.forkProblem])).toEqual([
      [0, 'Create a and edit b', ['a.txt', 'b.txt'], undefined],
      [1, 'Change a', ['a.txt'], undefined],
      [2, 'Delete b', ['b.txt'], undefined],
    ]);
  });
  it('says so for turns it cannot know about', () => {
    const old = [human('m0', 'old turn'), ai('x'), ...messages];
    const rows = buildTimeline(old, snapshots, { snapshotsDropped: false });
    expect(rows[0]).toMatchObject({ files: null, forkProblem: undefined });
    const mixed = buildTimeline([human('a', 'first', T(1)), human('b', 'no stamp'), human('c', 'last', T(5))], [], { snapshotsDropped: false });
    expect(mixed[0]!.forkProblem).toContain('before FlexCrew recorded');
    expect(mixed[2]!.forkProblem).toBeUndefined();
  });
  it('refuses forks from turns whose later snapshots were dropped', () => {
    const kept = snapshots.slice(2); // the two oldest are gone
    const rows = buildTimeline(messages, kept, { snapshotsDropped: true });
    expect(rows[0]!.forkProblem).toContain('too far back');
    expect(rows[1]!.forkProblem).toBeUndefined();
    expect(rows[2]!.forkProblem).toBeUndefined();
    expect(buildTimeline(messages, kept, { snapshotsDropped: false })[0]!.forkProblem).toBeUndefined();
  });
});

describe('turnChanges and filesAfterTurn', () => {
  it('shows each turn from before its first edit to after its last', () => {
    expect(turnChanges(messages, snapshots, 0, current)).toEqual([
      { path: 'a.txt', status: 'added', before: null, after: 'a1' },
      { path: 'b.txt', status: 'modified', before: 'b0', after: 'b1' },
    ]);
    expect(turnChanges(messages, snapshots, 1, current)).toEqual([{ path: 'a.txt', status: 'modified', before: 'a1', after: 'a2' }]);
    expect(turnChanges(messages, snapshots, 2, current)).toEqual([{ path: 'b.txt', status: 'deleted', before: 'b1', after: null }]);
  });
  it('gives the corrections that turn the present into the state after a turn', () => {
    expect([...filesAfterTurn(messages, snapshots, 0)]).toEqual([['a.txt', 'a1'], ['b.txt', 'b1']]);
    expect([...filesAfterTurn(messages, snapshots, 1)]).toEqual([['b.txt', 'b1']]);
    expect([...filesAfterTurn(messages, snapshots, 2)]).toEqual([]);
  });
  it('reads old snapshots that marked a missing file with an empty string', () => {
    const legacy = [{ id: 'x', label: 'edit', createdAt: T(2), files: { 'new.txt': '' } } as EditSnapshot];
    expect(turnChanges([human('m1', 'make it', T(1))], legacy, 0, () => 'hello')).toEqual([{ path: 'new.txt', status: 'added', before: null, after: 'hello' }]);
  });
  it('cuts the history at the end of a turn', () => {
    expect(historyThroughTurn(messages, 0)).toHaveLength(2);
    expect(historyThroughTurn(messages, 1)).toHaveLength(4);
    expect(historyThroughTurn(messages, 2)).toHaveLength(6);
    expect(() => historyThroughTurn(messages, 9)).toThrow();
  });
});

describe('createForkWorktree', () => {
  let repo: string;
  const run = (cwd: string, ...args: string[]) => {
    const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
    if (result.status !== 0) throw new Error(result.stderr);
    return result.stdout.trim();
  };
  beforeEach(() => {
    repo = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-fork-')));
    run(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'b.txt'), 'b0');
    fs.writeFileSync(path.join(repo, 'keep.txt'), 'same');
    run(repo, 'add', '.');
    run(repo, 'commit', '-q', '-m', 'first');
  });
  afterEach(() => fs.rmSync(repo, { recursive: true, force: true }));

  it('builds the project as it was after the turn and leaves the source untouched', () => {
    // The present: a.txt is at v2 (untracked), b.txt was deleted, keep.txt was edited by hand.
    fs.writeFileSync(path.join(repo, 'a.txt'), 'a2');
    fs.rmSync(path.join(repo, 'b.txt'));
    fs.writeFileSync(path.join(repo, 'keep.txt'), 'edited by hand');
    expect(uncommittedPaths(repo).sort()).toEqual(['a.txt', 'b.txt', 'keep.txt']);

    const worktree = createForkWorktree({ sourceFolder: repo, sessionName: 'code-fork-1', filesAfterTurn: filesAfterTurn(messages, snapshots, 0) });
    const read = (file: string) => fs.readFileSync(path.join(worktree.path, file), 'utf8');
    expect(read('a.txt')).toBe('a1');
    expect(read('b.txt')).toBe('b1');
    expect(read('keep.txt')).toBe('edited by hand');
    expect(worktree.branch).toBe('flexcrew/code-fork-1');
    // The source still holds the present.
    expect(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8')).toBe('a2');
    expect(fs.existsSync(path.join(repo, 'b.txt'))).toBe(false);
    expect(run(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
  });
  it('removes files that did not exist yet, and never writes outside the worktree', () => {
    fs.writeFileSync(path.join(repo, 'later.txt'), 'made in a later turn');
    const outside = path.join(path.dirname(repo), `escape-${path.basename(repo)}.txt`);
    const worktree = createForkWorktree({
      sourceFolder: repo, sessionName: 'code-fork-2',
      filesAfterTurn: new Map<string, string | null>([['later.txt', null], [`../escape-${path.basename(repo)}.txt`, 'x'], ['/etc/flexcrew-test', 'x'], ['.git/config', 'x'], ['.flexcrew/secret', 'x']]),
    });
    expect(fs.existsSync(path.join(worktree.path, 'later.txt'))).toBe(false);
    expect(fs.existsSync(outside)).toBe(false);
    expect(fs.existsSync(path.join(worktree.path, '.flexcrew', 'secret'))).toBe(false);
    expect(fs.readFileSync(path.join(worktree.path, '.git'), 'utf8')).toContain('gitdir');
  });
  it('refuses outside a Git repository', () => {
    const plain = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-plain-')));
    expect(() => createForkWorktree({ sourceFolder: plain, sessionName: 'x', filesAfterTurn: new Map() })).toThrow(ForkError);
    fs.rmSync(plain, { recursive: true, force: true });
  });
});

describe('safeRelative', () => {
  it('keeps .git and .flexcrew out however the path is written, and answers with forward slashes', () => {
    // Windows writes these with backslashes; the guard must see the same folders either way.
    for (const file of ['.git/config', '.git\\config', '.flexcrew/x', '.flexcrew\\x', 'src\\..\\.git\\HEAD', '..\\escape.txt', 'C:\\Windows\\x', '/etc/passwd']) {
      expect(safeRelative(file)).toBeNull();
    }
    expect(safeRelative('sub\\deep.txt')).toBe('sub/deep.txt');
    expect(safeRelative('./sub/../a.txt')).toBe('a.txt');
  });
});

describe('restoreFilesAfterTurn', () => {
  it('writes files back, removes ones that did not exist, backs up what it replaces, and leaves unsafe paths and unchanged files', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { restoreFilesAfterTurn } = await import('../../../src/services/timeline/restore.js');
    const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fc-restore-')));
    try {
      fs.writeFileSync(path.join(dir, 'a.txt'), 'later');
      fs.writeFileSync(path.join(dir, 'new.txt'), 'created later');
      fs.writeFileSync(path.join(dir, 'same.txt'), 'same');
      const result = restoreFilesAfterTurn({
        folder: dir,
        filesAfterTurn: new Map<string, string | null>([['a.txt', 'earlier'], ['new.txt', null], ['same.txt', 'same'], ['gone.txt', null], ['../escape.txt', 'x'], ['.flexcrew/x', 'y'], ['sub/deep.txt', 'was here']]),
        now: () => new Date('2026-01-02T03:04:05.678Z'),
      });
      expect(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8')).toBe('earlier');
      expect(fs.existsSync(path.join(dir, 'new.txt'))).toBe(false);
      expect(fs.readFileSync(path.join(dir, 'sub', 'deep.txt'), 'utf8')).toBe('was here');
      expect(result.restored.sort()).toEqual(['a.txt', 'sub/deep.txt']);
      expect(result.removed).toEqual(['new.txt']);
      expect(result.skipped.sort()).toEqual(['.flexcrew/x', '../escape.txt', 'gone.txt', 'same.txt'].sort());
      expect(fs.existsSync(path.join(dir, '..', 'escape.txt'))).toBe(false);
      const backup = result.backup!;
      expect(backup).toContain('rewind-backups');
      expect(fs.readFileSync(path.join(backup, 'a.txt'), 'utf8')).toBe('later');
      expect(fs.readFileSync(path.join(backup, 'new.txt'), 'utf8')).toBe('created later');
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('pruneRewindBackups', () => {
  it('keeps the newest backups and deletes the older folders with their files', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { pruneRewindBackups } = await import('../../../src/services/timeline/restore.js');
    const { localRepoAccess } = await import('../../../src/services/remote/repoAccess.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-prune-'));
    try {
      const base = path.join(dir, '.flexcrew', 'rewind-backups');
      const names = ['2026-01-01T00-00-00-000Z', '2026-01-02T00-00-00-000Z', '2026-01-03T00-00-00-000Z', '2026-01-04T00-00-00-000Z'];
      for (const name of names) { fs.mkdirSync(path.join(base, name, 'sub'), { recursive: true }); fs.writeFileSync(path.join(base, name, 'sub', 'f.txt'), name); }
      fs.mkdirSync(path.join(base, 'notes'));
      expect(pruneRewindBackups(dir, localRepoAccess, 2)).toEqual(names.slice(0, 2));
      expect(fs.readdirSync(base).sort()).toEqual(['2026-01-03T00-00-00-000Z', '2026-01-04T00-00-00-000Z', 'notes']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
