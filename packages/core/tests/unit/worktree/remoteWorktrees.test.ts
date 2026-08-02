import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { remoteRepoAccess } from '../../../src/services/review/repoAccess.js';
import type { SyncRemoteRun } from '../../../src/services/remote/remoteIo.js';
import {
  canUseWorktree, createSessionWorktree, findSessionWorktree, hasWork, listSessionWorktrees, removeSessionWorktree, touchSessionWorktree, worktreeWork,
} from '../../../src/services/worktree/sessionWorktrees.js';

const hasGit = spawnSync('git', ['--version']).status === 0;
const posix = process.platform !== 'win32';
const env = { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' };
/** A local shell stands in for the machine: the same command lines, run for real. */
const localShell: SyncRemoteRun = (command, input) => {
  const result = spawnSync('sh', ['-c', command], { input, env, maxBuffer: 30_000_000 });
  return { code: result.status ?? 1, stdout: result.stdout ?? Buffer.alloc(0), stderr: result.stderr?.toString('utf8') ?? '' };
};
const access = remoteRepoAccess(localShell);
const run = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
};

describe.runIf(hasGit && posix)('a worktree for a chat on a remote machine', () => {
  let base: string;
  let repo: string;
  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-remote-wt-')));
    repo = path.join(base, 'project');
    fs.mkdirSync(repo);
    run(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n');
    fs.writeFileSync(path.join(repo, '.gitignore'), '.env\n');
    run(repo, 'add', '.');
    run(repo, 'commit', '-q', '-m', 'first');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  it('creates the worktree on the machine, hides it from status and copies the ignored files that are asked for', () => {
    fs.writeFileSync(path.join(repo, '.env'), 'SECRET=1\n');
    fs.writeFileSync(path.join(repo, '.worktreeinclude'), '.env\n');
    expect(canUseWorktree(repo, access)).toBe(true);
    const created = createSessionWorktree({ folder: repo, sessionName: 'code-1', branchPrefix: 'feat', access });
    expect(created).toMatchObject({ repoRoot: repo, branch: 'feat/code-1', path: path.join(repo, '.flexcrew', 'worktrees', 'code-1') });
    expect(created.copied).toEqual(['.env']);
    expect(fs.readFileSync(path.join(created.path, '.env'), 'utf8')).toBe('SECRET=1\n');
    expect(run(repo, 'branch', '--list', 'feat/code-1')).toContain('feat/code-1');
    expect(run(repo, 'status', '--porcelain')).not.toContain('.flexcrew');
    // Creating again returns the same worktree; the record is found from the main checkout or from inside it.
    expect(createSessionWorktree({ folder: repo, sessionName: 'code-1', access }).path).toBe(created.path);
    expect(findSessionWorktree(repo, 'code-1', access)?.branch).toBe('feat/code-1');
    expect(findSessionWorktree(created.path, 'code-1', access)?.repoRoot).toBe(repo);
    expect(listSessionWorktrees(repo, access).map(item => item.sessionName)).toEqual(['code-1']);
    expect(findSessionWorktree(repo, 'other-chat', access)).toBeNull();
    expect(touchSessionWorktree(created, () => new Date('2030-01-01T00:00:00Z'), access).lastUsedAt).toBe('2030-01-01T00:00:00.000Z');
  });

  it('refuses a repository without commits and a folder that is not one', () => {
    const empty = path.join(base, 'empty');
    fs.mkdirSync(empty);
    run(empty, 'init', '-q');
    expect(canUseWorktree(empty, access)).toBe(false);
    expect(() => createSessionWorktree({ folder: empty, sessionName: 'x', access })).toThrow(/no commits/);
    expect(() => createSessionWorktree({ folder: base, sessionName: 'x', access })).toThrow(/not a Git repository/);
  });

  it('sees uncommitted files and unpushed commits, and removes only with exactly that loss confirmed', () => {
    const wt = createSessionWorktree({ folder: repo, sessionName: 'code-2', access });
    expect(hasWork(worktreeWork(wt, access))).toBe(false);
    fs.writeFileSync(path.join(wt.path, 'new.txt'), 'x');
    const work = worktreeWork(wt, access);
    expect(work.uncommitted).toEqual(['new.txt']);
    expect(removeSessionWorktree(wt, undefined, access)).toMatchObject({ status: 'needs-confirmation' });
    expect(fs.existsSync(wt.path)).toBe(true);
    // A confirmation for a different state removes nothing.
    expect(removeSessionWorktree(wt, { uncommitted: [], unpushed: [] }, access)).toMatchObject({ status: 'needs-confirmation' });
    run(wt.path, 'add', '.');
    run(wt.path, 'commit', '-q', '-m', 'work');
    const committed = worktreeWork(wt, access);
    expect(committed.unpushed).toHaveLength(1);
    expect(removeSessionWorktree(wt, work, access)).toMatchObject({ status: 'needs-confirmation' });
    expect(removeSessionWorktree(wt, committed, access)).toEqual({ status: 'removed' });
    expect(fs.existsSync(wt.path)).toBe(false);
    expect(run(repo, 'branch', '--list', wt.branch)).toBe('');
    expect(findSessionWorktree(repo, 'code-2', access)).toBeNull();
    expect(fs.existsSync(path.join(repo, '.flexcrew', 'worktrees', 'code-2.json'))).toBe(false);
  });

  it('does not copy symlinks or files outside the repository named in .worktreeinclude', () => {
    fs.writeFileSync(path.join(base, 'outside.txt'), 'private');
    fs.symlinkSync(path.join(base, 'outside.txt'), path.join(repo, 'linked.env'));
    fs.writeFileSync(path.join(repo, '.gitignore'), '.env\nlinked.env\n');
    fs.writeFileSync(path.join(repo, '.worktreeinclude'), 'linked.env\n../outside.txt\n');
    const wt = createSessionWorktree({ folder: repo, sessionName: 'code-3', access });
    expect(wt.copied).toEqual([]);
    expect(fs.existsSync(path.join(wt.path, 'linked.env'))).toBe(false);
  });
});
