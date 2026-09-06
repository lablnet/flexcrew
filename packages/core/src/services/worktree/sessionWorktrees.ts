/**
 * A Git worktree per chat: `<repo>/.flexcrew/worktrees/<chat>` on branch `<prefix>/<chat>`, so
 * several chats can change the same project without touching each other's files.
 *
 * Removing a worktree is the one destructive step. It is refused while the worktree holds work
 * that exists nowhere else (uncommitted changes, or commits that are on no remote and were made
 * after the worktree was created) unless the caller passes the loss the user confirmed.
 */
import { localRepoAccess, type RepoAccess } from '../remote/repoAccess.js';
import { isSafeBranchName } from '../git/gitHost.js';
import { copyIncludedFiles } from './worktreeInclude.js';
import { WORKTREES_PARTS, worktreeBranch, worktreePath, worktreeSlug } from './worktreeNames.js';

/** Days after its last use that an untouched worktree is offered for cleanup. */
export const WORKTREE_IDLE_DAYS = 30;

export interface SessionWorktree {
  sessionName: string;
  /** Repository the worktree was created from. */
  repoRoot: string;
  path: string;
  branch: string;
  /** Commit the worktree started from; commits after it that are on no remote are "unpushed". */
  baseCommit: string;
  createdAt: string;
  lastUsedAt: string;
}

export interface WorktreeWork {
  /** Files with uncommitted changes, including untracked ones (repository-relative). */
  uncommitted: string[];
  /** Commits made in the worktree that are on no remote (short hash and subject). */
  unpushed: string[];
}

export interface CreateWorktreeOptions {
  folder: string;
  sessionName: string;
  /** "Branch prefix" setting. */
  branchPrefix?: string;
  /** Name the branch after this instead of the chat (e.g. `42-fix-login` for an issue). The folder still follows the chat. */
  branchSlug?: string;
  /** Commit the worktree starts from (default: the repository's current commit). */
  startPoint?: string;
  now?: () => Date;
  /** Where the repository is: this computer (default) or a machine over ssh. */
  access?: RepoAccess;
}

const metaFile = (access: RepoAccess, repoRoot: string, slug: string) => access.path.join(repoRoot, ...WORKTREES_PARTS, `${slug}.json`);

/**
 * The metadata file sits inside the repository, so its content is not trusted: the folder is recomputed from the
 * repository and the file's own name, the branch must be a safe name and the commit a hash. Anything else is ignored.
 */
function readMeta(access: RepoAccess, repoRoot: string, slug: string): SessionWorktree | null {
  try {
    const file = metaFile(access, repoRoot, slug);
    if (access.kindOf(file) !== 'file') return null;
    const raw = JSON.parse(access.readFile(file).toString('utf8')) as Partial<SessionWorktree>;
    const fields: Array<keyof SessionWorktree> = ['sessionName', 'repoRoot', 'path', 'branch', 'baseCommit', 'createdAt', 'lastUsedAt'];
    if (!fields.every(field => typeof raw[field] === 'string' && raw[field])) return null;
    const meta = raw as SessionWorktree;
    if (meta.repoRoot !== repoRoot || meta.path !== worktreePath(repoRoot, slug, access.path)) return null;
    if (!isSafeBranchName(meta.branch) || !/^[0-9a-f]{7,64}$/i.test(meta.baseCommit)) return null;
    return meta;
  } catch {
    return null;
  }
}

function writeMeta(access: RepoAccess, worktree: SessionWorktree): void {
  const file = metaFile(access, worktree.repoRoot, access.path.basename(worktree.path));
  access.mkdirp(access.path.dirname(file));
  access.writeFileAtomic(file, Buffer.from(JSON.stringify(worktree, null, 2), 'utf8'));
}

/** Keep FlexCrew's worktrees out of the project's own status without editing its `.gitignore`. */
function excludeWorktreesDir(access: RepoAccess, repoRoot: string): void {
  const common = access.git(repoRoot, ['rev-parse', '--git-common-dir']);
  if (!common.ok) return;
  const exclude = access.path.resolve(repoRoot, common.stdout.trim(), 'info', 'exclude');
  const line = `/${WORKTREES_PARTS.join('/')}/`;
  try {
    const current = access.kindOf(exclude) === 'file' ? access.readFile(exclude).toString('utf8') : '';
    if (current.split(/\r?\n/).includes(line)) return;
    access.mkdirp(access.path.dirname(exclude));
    access.writeFileAtomic(exclude, Buffer.from(`${current}${current && !current.endsWith('\n') ? '\n' : ''}${line}\n`, 'utf8'));
  } catch {
    // Not being able to hide the folder does not stop the worktree from working.
  }
}

/** Whether a worktree can be offered for `folder` (it is inside a Git repository with a commit). */
export function canUseWorktree(folder: string, access: RepoAccess = localRepoAccess): boolean {
  const root = access.repositoryRoot(folder);
  return !!root && access.git(root, ['rev-parse', '--verify', 'HEAD']).ok;
}

/** The worktree of a chat in the repository containing `folder`, if it has one and it still exists. */
export function findSessionWorktree(folder: string, sessionName: string, access: RepoAccess = localRepoAccess): SessionWorktree | null {
  const repoRoot = mainRepositoryRoot(folder, access);
  if (!repoRoot) return null;
  const meta = readMeta(access, repoRoot, worktreeSlug(sessionName));
  return meta && meta.sessionName === sessionName && access.exists(meta.path) ? meta : null;
}

/** The main checkout of the repository `folder` belongs to (also when `folder` is itself a worktree). */
function mainRepositoryRoot(folder: string, access: RepoAccess): string | null {
  const root = access.repositoryRoot(folder);
  if (!root) return null;
  const common = access.git(root, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const dir = common.stdout.trim();
  // For a normal repository the common dir is `<root>/.git`.
  return common.ok && access.path.basename(dir) === '.git' ? access.path.dirname(dir) : root;
}

/**
 * Create the chat's worktree (or return the one it already has). The new branch starts at the
 * repository's current commit; ignored files listed in `.worktreeinclude` are copied in.
 */
export function createSessionWorktree(options: CreateWorktreeOptions): SessionWorktree & { copied: string[] } {
  const access = options.access ?? localRepoAccess;
  const { git } = access;
  const repoRoot = mainRepositoryRoot(options.folder, access);
  if (!repoRoot) throw new Error('This folder is not a Git repository, so it cannot have a worktree.');
  const head = git(repoRoot, ['rev-parse', '--verify', `${options.startPoint ?? 'HEAD'}^{commit}`]);
  if (!head.ok) throw new Error(options.startPoint ? 'The commit to start from does not exist in this repository.' : 'This repository has no commits yet. Make a first commit, then try again.');

  const existing = findSessionWorktree(repoRoot, options.sessionName, access);
  if (existing) return { ...touchSessionWorktree(existing, options.now, access), copied: [] };

  const slug = worktreeSlug(options.sessionName);
  const target = worktreePath(repoRoot, slug, access.path);
  if (access.exists(target)) throw new Error(`A folder already exists at ${target}. Remove it or rename the chat, then try again.`);
  const branch = worktreeBranch(options.branchPrefix, options.branchSlug ? worktreeSlug(options.branchSlug) : slug);
  if (git(repoRoot, ['show-ref', '--verify', '--quiet', `refs/heads/${branch}`]).ok) {
    throw new Error(`The branch ${branch} already exists. Delete it or choose another branch prefix in Settings.`);
  }

  excludeWorktreesDir(access, repoRoot);
  access.mkdirp(access.path.dirname(target));
  const added = git(repoRoot, ['worktree', 'add', '-b', branch, target, head.stdout.trim()]);
  if (!added.ok) throw new Error(`Git could not create the worktree: ${added.stderr.trim() || 'unknown error'}`);

  const now = (options.now?.() ?? new Date()).toISOString();
  const worktree: SessionWorktree = {
    sessionName: options.sessionName, repoRoot, path: access.realpath(target), branch,
    baseCommit: head.stdout.trim(), createdAt: now, lastUsedAt: now,
  };
  writeMeta(access, worktree);
  return { ...worktree, copied: copyIncludedFiles(repoRoot, worktree.path, access) };
}

/** Record that the worktree was used now (it is not "idle" for cleanup). */
export function touchSessionWorktree(worktree: SessionWorktree, now?: () => Date, access: RepoAccess = localRepoAccess): SessionWorktree {
  const touched = { ...worktree, lastUsedAt: (now?.() ?? new Date()).toISOString() };
  writeMeta(access, touched);
  return touched;
}

/** Every FlexCrew worktree of the repository containing `folder`. */
export function listSessionWorktrees(folder: string, access: RepoAccess = localRepoAccess): SessionWorktree[] {
  const repoRoot = mainRepositoryRoot(folder, access);
  if (!repoRoot) return [];
  const files = access.listDir(access.path.join(repoRoot, ...WORKTREES_PARTS)).filter(name => name.endsWith('.json'));
  return files
    .map(name => readMeta(access, repoRoot, name.slice(0, -'.json'.length)))
    .filter((meta): meta is SessionWorktree => !!meta && access.exists(meta.path))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Work in the worktree that exists nowhere else. Both lists empty: removing it loses nothing. */
export function worktreeWork(worktree: SessionWorktree, access: RepoAccess = localRepoAccess): WorktreeWork {
  const { git } = access;
  const status = git(worktree.path, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (!status.ok) throw new Error(`Git could not read the worktree: ${status.stderr.trim() || 'unknown error'}`);
  const uncommitted = status.stdout.split('\0').filter(Boolean).map(entry => entry.slice(3)).filter(Boolean);
  // Commits since the worktree was created that no remote has.
  const log = git(worktree.path, ['log', '--format=%h %s', 'HEAD', '--not', worktree.baseCommit, '--remotes']);
  if (!log.ok) throw new Error(`Git could not read the worktree's history: ${log.stderr.trim() || 'unknown error'}`);
  return { uncommitted, unpushed: log.stdout.split('\n').map(line => line.trim()).filter(Boolean) };
}

export function hasWork(work: WorktreeWork): boolean {
  return work.uncommitted.length > 0 || work.unpushed.length > 0;
}

/** What the user is told will be lost, as short lines for a confirmation. */
export function describeWorktreeLoss(work: WorktreeWork, limit = 8): string[] {
  const lines: string[] = [];
  if (work.uncommitted.length) {
    lines.push(`${work.uncommitted.length} file${work.uncommitted.length === 1 ? '' : 's'} with changes that were never committed:`);
    lines.push(...work.uncommitted.slice(0, limit).map(file => `  ${file}`));
    if (work.uncommitted.length > limit) lines.push(`  and ${work.uncommitted.length - limit} more`);
  }
  if (work.unpushed.length) {
    lines.push(`${work.unpushed.length} commit${work.unpushed.length === 1 ? '' : 's'} that exist only in this worktree:`);
    lines.push(...work.unpushed.slice(0, limit).map(commit => `  ${commit}`));
    if (work.unpushed.length > limit) lines.push(`  and ${work.unpushed.length - limit} more`);
  }
  return lines;
}

export type RemoveWorktreeResult =
  | { status: 'removed' }
  /** Nothing was removed: the worktree holds work. Show `work` and call again with it as `confirmedLoss`. */
  | { status: 'needs-confirmation'; work: WorktreeWork };

/**
 * Remove a chat's worktree and its branch. With work in it, nothing is removed until the caller
 * passes back, as `confirmedLoss`, exactly the work the user was shown: if anything changed in
 * between (a new commit, another file), confirmation is asked again for the new state.
 */
export function removeSessionWorktree(worktree: SessionWorktree, confirmedLoss?: WorktreeWork, access: RepoAccess = localRepoAccess): RemoveWorktreeResult {
  const { git } = access;
  const exists = access.exists(worktree.path);
  if (exists) {
    const work = worktreeWork(worktree, access);
    if (hasWork(work) && JSON.stringify(work) !== JSON.stringify(confirmedLoss)) return { status: 'needs-confirmation', work };
    const removed = git(worktree.repoRoot, ['worktree', 'remove', '--force', worktree.path]);
    if (!removed.ok) throw new Error(`Git could not remove the worktree: ${removed.stderr.trim() || 'unknown error'}`);
  }
  git(worktree.repoRoot, ['worktree', 'prune']);
  // The branch goes with the worktree; by now the user has confirmed any commits only it had.
  git(worktree.repoRoot, ['branch', '-D', '--', worktree.branch]);
  access.remove(metaFile(access, worktree.repoRoot, access.path.basename(worktree.path)));
  return { status: 'removed' };
}

/** Worktrees not used for `WORKTREE_IDLE_DAYS`, oldest first. They are offered for cleanup, never removed silently. */
export function idleWorktrees(worktrees: readonly SessionWorktree[], now: Date, idleDays = WORKTREE_IDLE_DAYS): SessionWorktree[] {
  const cutoff = now.getTime() - idleDays * 24 * 60 * 60 * 1000;
  return worktrees
    .filter(worktree => { const used = Date.parse(worktree.lastUsedAt); return Number.isFinite(used) && used < cutoff; })
    .sort((a, b) => a.lastUsedAt.localeCompare(b.lastUsedAt));
}
