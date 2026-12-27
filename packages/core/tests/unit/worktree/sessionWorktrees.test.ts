import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import {
  canUseWorktree, createSessionWorktree, describeWorktreeLoss, findSessionWorktree, hasWork, idleWorktrees,
  listSessionWorktrees, removeSessionWorktree, touchSessionWorktree, worktreeWork,
} from '../../../src/services/worktree/sessionWorktrees.js';
import { isValidBranchPrefix, worktreeBranch, worktreeSlug } from '../../../src/services/worktree/worktreeNames.js';
import { parseWorktreeInclude } from '../../../src/services/worktree/worktreeInclude.js';

const hasGit = spawnSync('git', ['--version']).status === 0;

function run(cwd: string, ...args: string[]): string {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@example.com' } });
  if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
}

describe('worktree names', () => {
  it('turns chat names into safe folder and branch segments', () => {
    expect(worktreeSlug('code-2026-11-25-10-30')).toBe('code-2026-11-25-10-30');
    expect(worktreeSlug('Fix the login bug!')).toBe('Fix-the-login-bug');
    expect(worktreeSlug('../../etc/passwd')).toBe('etc-passwd');
    expect(worktreeSlug('a..b.lock')).toBe('a.b');
    expect(worktreeSlug('...')).toBe('chat');
    expect(worktreeSlug('')).toBe('chat');
    expect(worktreeSlug('x'.repeat(200)).length).toBe(60);
    expect(worktreeSlug('-leading-and-trailing.')).toBe('leading-and-trailing');
  });

  it('accepts only branch prefixes Git accepts and falls back to the default', () => {
    for (const good of ['flexcrew', 'feat', 'user/umer', 'team_1/wip.x']) expect(isValidBranchPrefix(good)).toBe(true);
    for (const bad of ['', '/x', 'x/', 'a//b', '.hidden', '-dash', 'a..b', 'with space', 'x.lock', 'a/b.', 'ref~1', 'x:y', 42, null, 'p'.repeat(61)]) {
      expect(isValidBranchPrefix(bad)).toBe(false);
    }
    expect(worktreeBranch('feat', 'login')).toBe('feat/login');
    expect(worktreeBranch('bad prefix', 'login')).toBe('flexcrew/login');
    expect(worktreeBranch(undefined, 'login')).toBe('flexcrew/login');
  });

  it('keeps the branch rules free of Node imports (Settings loads them in the renderer)', () => {
    const source = fs.readFileSync(new URL('../../../src/services/worktree/branchNames.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/from\s+'(node:|fs|path|child_process)/);
    const preferences = fs.readFileSync(new URL('../../../src/services/settings/preferences.ts', import.meta.url), 'utf8');
    expect(preferences).toContain("'../worktree/branchNames.js'");
    expect(preferences).not.toContain('worktreeNames.js');
  });

  it('reads .worktreeinclude and drops anything that could leave the repository', () => {
    expect(parseWorktreeInclude('# local settings\n.env\n\n./config/local.json\nsecrets/\n')).toEqual(['.env', 'config/local.json', 'secrets']);
    expect(parseWorktreeInclude('/etc/passwd\n../outside\nC:\\x\n!.env\na/../../b\nok.txt')).toEqual(['ok.txt']);
  });
});

describe.runIf(hasGit)('session worktrees (real repository)', () => {
  let base: string;
  let repo: string;

  beforeEach(() => {
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-wt-')));
    repo = path.join(base, 'project');
    fs.mkdirSync(path.join(repo, 'src'), { recursive: true });
    run(repo, 'init', '-q', '-b', 'main');
    fs.writeFileSync(path.join(repo, 'src', 'a.txt'), 'one\n');
    fs.writeFileSync(path.join(repo, '.gitignore'), '.env\nlocal/\nnode_modules/\n');
    run(repo, 'add', '.');
    run(repo, 'commit', '-q', '-m', 'first');
  });
  afterEach(() => fs.rmSync(base, { recursive: true, force: true }));

  const create = (sessionName = 'code-chat-1', branchPrefix?: string) => createSessionWorktree({ folder: repo, sessionName, branchPrefix });

  it('is offered only for a repository that has a commit', () => {
    expect(canUseWorktree(repo)).toBe(true);
    expect(canUseWorktree(path.join(repo, 'src'))).toBe(true);
    const plain = path.join(base, 'plain');
    fs.mkdirSync(plain);
    expect(canUseWorktree(plain)).toBe(false);
    const empty = path.join(base, 'empty');
    fs.mkdirSync(empty);
    run(empty, 'init', '-q');
    expect(canUseWorktree(empty)).toBe(false);
    expect(() => createSessionWorktree({ folder: plain, sessionName: 'x' })).toThrow(/not a Git repository/);
    expect(() => createSessionWorktree({ folder: empty, sessionName: 'x' })).toThrow(/no commits/);
  });

  it('creates the worktree on its own branch inside .flexcrew/worktrees', () => {
    const worktree = create('code-chat-1', 'feat');
    expect(worktree.path).toBe(path.join(repo, '.flexcrew', 'worktrees', 'code-chat-1'));
    expect(worktree.branch).toBe('feat/code-chat-1');
    expect(fs.readFileSync(path.join(worktree.path, 'src', 'a.txt'), 'utf8')).toBe('one\n');
    expect(run(worktree.path, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('feat/code-chat-1');
    expect(worktree.baseCommit).toBe(run(repo, 'rev-parse', 'HEAD'));
    // The project itself stays clean and on its own branch.
    expect(run(repo, 'status', '--porcelain')).toBe('');
    expect(run(repo, 'rev-parse', '--abbrev-ref', 'HEAD')).toBe('main');
  });

  it('returns the same worktree when the chat asks again, also from inside it', () => {
    const first = create();
    const again = create();
    expect(again.path).toBe(first.path);
    expect(again.createdAt).toBe(first.createdAt);
    expect(createSessionWorktree({ folder: first.path, sessionName: 'code-chat-1' }).path).toBe(first.path);
    expect(findSessionWorktree(repo, 'code-chat-1')?.branch).toBe(first.branch);
    expect(findSessionWorktree(repo, 'another-chat')).toBeNull();
    expect(listSessionWorktrees(repo).map(w => w.sessionName)).toEqual(['code-chat-1']);
  });

  it('ignores a metadata file that was edited to point elsewhere or to an unsafe branch', () => {
    const first = create();
    const file = path.join(repo, '.flexcrew', 'worktrees', 'code-chat-1.json');
    const original = fs.readFileSync(file, 'utf8');
    for (const change of [{ path: path.join(os.tmpdir(), 'elsewhere') }, { branch: '-D' }, { branch: 'a..b' }, { baseCommit: '--force' }, { repoRoot: '/somewhere/else' }]) {
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(original), ...change }));
      expect(findSessionWorktree(repo, 'code-chat-1')).toBeNull();
      expect(listSessionWorktrees(repo)).toEqual([]);
    }
    fs.writeFileSync(file, original);
    expect(findSessionWorktree(repo, 'code-chat-1')?.path).toBe(first.path);
  });

  it('still finds a worktree whose file wrote the same folders another way, and answers in this system\'s form', () => {
    // Earlier versions stored Git's `C:/...` form on Windows; a trailing slash is the same kind of difference everywhere.
    const first = create();
    const file = path.join(repo, '.flexcrew', 'worktrees', 'code-chat-1.json');
    const original = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...original, repoRoot: `${original.repoRoot}/`, path: `${original.path}/` }));
    expect(findSessionWorktree(repo, 'code-chat-1')).toMatchObject({ repoRoot: first.repoRoot, path: first.path });
  });

  it('gives two chats separate files', () => {
    const one = create('code-chat-1');
    const two = create('code-chat-2');
    fs.writeFileSync(path.join(one.path, 'src', 'a.txt'), 'changed in one\n');
    expect(fs.readFileSync(path.join(two.path, 'src', 'a.txt'), 'utf8')).toBe('one\n');
    expect(fs.readFileSync(path.join(repo, 'src', 'a.txt'), 'utf8')).toBe('one\n');
    expect(listSessionWorktrees(repo).map(w => w.sessionName)).toEqual(['code-chat-1', 'code-chat-2']);
  });

  it('copies only ignored files that .worktreeinclude names', () => {
    fs.writeFileSync(path.join(repo, '.env'), 'KEY=1\n');
    fs.mkdirSync(path.join(repo, 'local'));
    fs.writeFileSync(path.join(repo, 'local', 'settings.json'), '{}');
    fs.mkdirSync(path.join(repo, 'node_modules', 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(repo, 'node_modules', 'pkg', 'index.js'), 'x');
    fs.writeFileSync(path.join(repo, 'untracked.txt'), 'not ignored');
    fs.writeFileSync(path.join(repo, '.worktreeinclude'), '# keep local config\n.env\nlocal/\nuntracked.txt\n../outside\n');
    fs.writeFileSync(path.join(base, 'outside'), 'secret');

    const worktree = create();
    expect(worktree.copied.sort()).toEqual(['.env', 'local/settings.json']);
    expect(fs.readFileSync(path.join(worktree.path, '.env'), 'utf8')).toBe('KEY=1\n');
    expect(fs.existsSync(path.join(worktree.path, 'node_modules'))).toBe(false);
    // Not ignored by Git, so it is not this file's business.
    expect(fs.existsSync(path.join(worktree.path, 'untracked.txt'))).toBe(false);
    expect(fs.existsSync(path.join(worktree.path, '..', 'outside'))).toBe(false);
  });

  it('works without a .worktreeinclude file', () => {
    expect(create().copied).toEqual([]);
  });

  it('reports uncommitted files and commits that are on no remote', () => {
    const worktree = create();
    expect(worktreeWork(worktree)).toEqual({ uncommitted: [], unpushed: [] });
    expect(hasWork(worktreeWork(worktree))).toBe(false);

    fs.writeFileSync(path.join(worktree.path, 'src', 'a.txt'), 'changed\n');
    fs.writeFileSync(path.join(worktree.path, 'new file.txt'), 'new\n');
    expect(worktreeWork(worktree).uncommitted.sort()).toEqual(['new file.txt', 'src/a.txt']);

    run(worktree.path, 'add', '.');
    run(worktree.path, 'commit', '-q', '-m', 'work in the chat');
    const work = worktreeWork(worktree);
    expect(work.uncommitted).toEqual([]);
    expect(work.unpushed).toHaveLength(1);
    expect(work.unpushed[0]).toMatch(/^[0-9a-f]+ work in the chat$/);
    expect(describeWorktreeLoss(work).join('\n')).toMatch(/1 commit that exist only in this worktree/);
  });

  it('does not count commits a remote already has', () => {
    const remote = path.join(base, 'remote.git');
    run(base, 'init', '-q', '--bare', remote);
    run(repo, 'remote', 'add', 'origin', remote);
    const worktree = create();
    fs.writeFileSync(path.join(worktree.path, 'pushed.txt'), 'x');
    run(worktree.path, 'add', '.');
    run(worktree.path, 'commit', '-q', '-m', 'pushed work');
    expect(worktreeWork(worktree).unpushed).toHaveLength(1);
    run(worktree.path, 'push', '-q', 'origin', worktree.branch);
    expect(worktreeWork(worktree)).toEqual({ uncommitted: [], unpushed: [] });
    expect(removeSessionWorktree(worktree)).toEqual({ status: 'removed' });
  });

  it('removes a worktree with no work, and its branch', () => {
    const worktree = create();
    expect(removeSessionWorktree(worktree)).toEqual({ status: 'removed' });
    expect(fs.existsSync(worktree.path)).toBe(false);
    expect(run(repo, 'branch', '--list', worktree.branch)).toBe('');
    expect(listSessionWorktrees(repo)).toEqual([]);
    expect(findSessionWorktree(repo, 'code-chat-1')).toBeNull();
    // The name is free again.
    expect(create().path).toBe(worktree.path);
  });

  it('refuses to remove uncommitted or unpushed work until exactly that loss is confirmed', () => {
    const worktree = create();
    fs.writeFileSync(path.join(worktree.path, 'draft.txt'), 'unsaved idea');
    const first = removeSessionWorktree(worktree);
    expect(first).toMatchObject({ status: 'needs-confirmation', work: { uncommitted: ['draft.txt'] } });
    expect(fs.existsSync(path.join(worktree.path, 'draft.txt'))).toBe(true);

    // More work appears after the user was asked: the old confirmation no longer covers it.
    const shown = (first as { work: { uncommitted: string[]; unpushed: string[] } }).work;
    fs.writeFileSync(path.join(worktree.path, 'second.txt'), 'more');
    const second = removeSessionWorktree(worktree, shown);
    expect(second.status).toBe('needs-confirmation');
    expect(fs.existsSync(worktree.path)).toBe(true);

    run(worktree.path, 'add', '.');
    run(worktree.path, 'commit', '-q', '-m', 'only here');
    const third = removeSessionWorktree(worktree);
    expect(third).toMatchObject({ status: 'needs-confirmation', work: { uncommitted: [] } });
    const confirmed = (third as { work: { uncommitted: string[]; unpushed: string[] } }).work;
    expect(confirmed.unpushed).toHaveLength(1);
    expect(describeWorktreeLoss(confirmed).length).toBeGreaterThan(1);

    expect(removeSessionWorktree(worktree, confirmed)).toEqual({ status: 'removed' });
    expect(fs.existsSync(worktree.path)).toBe(false);
    expect(run(repo, 'branch', '--list', worktree.branch)).toBe('');
  });

  it('cleans up the record of a worktree whose folder is already gone', () => {
    const worktree = create();
    fs.rmSync(worktree.path, { recursive: true, force: true });
    expect(listSessionWorktrees(repo)).toEqual([]);
    expect(removeSessionWorktree(worktree)).toEqual({ status: 'removed' });
    expect(create().path).toBe(worktree.path);
  });

  it('refuses a name that is already taken by a folder or a branch', () => {
    run(repo, 'branch', 'flexcrew/taken');
    expect(() => create('taken')).toThrow(/already exists/);
    fs.mkdirSync(path.join(repo, '.flexcrew', 'worktrees', 'occupied'), { recursive: true });
    expect(() => create('occupied')).toThrow(/already exists/);
  });

  it('offers worktrees for cleanup only after 30 idle days, and using one resets the clock', () => {
    const created = new Date('2026-10-01T10:00:00Z');
    const old = createSessionWorktree({ folder: repo, sessionName: 'old-chat', now: () => created });
    const recent = createSessionWorktree({ folder: repo, sessionName: 'recent-chat', now: () => new Date('2026-11-20T10:00:00Z') });
    const now = new Date('2026-11-25T10:00:00Z');
    expect(idleWorktrees(listSessionWorktrees(repo), now).map(w => w.sessionName)).toEqual(['old-chat']);
    touchSessionWorktree(old, () => now);
    expect(idleWorktrees(listSessionWorktrees(repo), now)).toEqual([]);
    expect(idleWorktrees([{ ...recent, lastUsedAt: 'not a date' }], now)).toEqual([]);
  });
});
