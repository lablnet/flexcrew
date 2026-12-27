/**
 * "Fork from here": a new worktree that holds the project as it was right after a turn. It starts
 * at the source folder's current commit, receives the source's uncommitted work, and then the
 * corrections from `filesAfterTurn`. The source folder is only read. Everything goes through a
 * `RepoAccess`, so a chat on another machine forks on that machine.
 */
import { posix } from 'node:path';
import { localRepoAccess, type RepoAccess } from '../remote/repoAccess.js';
import { createSessionWorktree, type SessionWorktree } from '../worktree/sessionWorktrees.js';

export class ForkError extends Error {}

/**
 * A repository-relative path that stays inside the folder and outside FlexCrew's and Git's own data.
 * Returned with forward slashes, the way Git names paths, on every system.
 *
 * Normalized with POSIX rules on purpose: the platform's own `normalize` turns `/` into `\` on
 * Windows, after which the `.git` and `.flexcrew` checks below would see one long segment and let
 * those folders through.
 */
export function safeRelative(file: string): string | null {
  if (!file || file.startsWith('/') || /^[A-Za-z]:[\\/]/.test(file) || file.includes('\0')) return null;
  const normal = posix.normalize(file.replace(/\\/g, '/'));
  const parts = normal.split('/');
  if (normal.startsWith('..') || parts.some(part => part === '..' || part === '.git')) return null;
  if (parts[0] === '.flexcrew') return null;
  return normal;
}

/** Resolve `file` inside `root`, refusing a path whose existing parents leave it through a symlink. */
export function inside(root: string, file: string, access: RepoAccess): string | null {
  const relative = safeRelative(file);
  if (!relative) return null;
  const target = access.path.join(root, relative);
  let parent = access.path.dirname(target);
  while (!access.exists(parent) && parent !== access.path.dirname(parent)) parent = access.path.dirname(parent);
  const real = access.realpath(parent);
  return real === root || real.startsWith(root + '/') || real.startsWith(root + access.path.sep) ? target : null;
}

/** Paths with uncommitted changes in `folder`, untracked files included (ignored files are not). */
export function uncommittedPaths(folder: string, access: RepoAccess = localRepoAccess): string[] {
  const status = access.git(folder, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  if (!status.ok) throw new ForkError('Git could not read the changes in this folder.');
  const entries = status.stdout.split('\0');
  const paths: string[] = [];
  for (let index = 0; index < entries.length; index++) {
    const entry = entries[index]!;
    if (entry.length < 4) continue;
    paths.push(entry.slice(3));
    // A rename or copy is followed by its original path.
    if (entry[0] === 'R' || entry[0] === 'C') { const original = entries[++index]; if (original) paths.push(original); }
  }
  return paths;
}

export interface ForkOptions {
  /** The chat's folder (a project folder or a worktree). */
  sourceFolder: string;
  /** Name of the new chat; its worktree and branch are named after it. */
  sessionName: string;
  branchPrefix?: string;
  /** Corrections from `filesAfterTurn`: content right after the turn, or null when the file did not exist. */
  filesAfterTurn: ReadonlyMap<string, string | null>;
  now?: () => Date;
  /** Where the folder is: this computer (default) or another machine. */
  access?: RepoAccess;
}

/** Create the fork's worktree. Throws `ForkError` in words for the user; never changes `sourceFolder`. */
export function createForkWorktree(options: ForkOptions): SessionWorktree {
  const access = options.access ?? localRepoAccess;
  const source = access.realpath(options.sourceFolder);
  const head = access.git(source, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!head.ok) throw new ForkError('Forking needs a Git repository with at least one commit.');
  const changed = uncommittedPaths(source, access);

  let worktree: SessionWorktree;
  try {
    worktree = createSessionWorktree({ folder: source, sessionName: options.sessionName, branchPrefix: options.branchPrefix, startPoint: head.stdout.trim(), now: options.now, access });
  } catch (error) {
    throw new ForkError(error instanceof Error ? error.message : String(error));
  }
  const root = worktree.path;

  // 1. The source's uncommitted work, byte for byte.
  for (const file of changed) {
    const relative = safeRelative(file.replace(/\/$/, ''));
    const target = relative ? inside(root, relative, access) : null;
    if (!relative || !target) continue;
    const from = access.path.join(source, relative);
    const kind = access.kindOf(from);
    if (kind === 'file') {
      access.mkdirp(access.path.dirname(target));
      access.writeFileAtomic(target, access.readFile(from));
    } else if (kind === null) {
      access.remove(target);
    }
    // Symlinks and folders are left as the commit has them.
  }

  // 2. Undo what later turns changed.
  for (const [file, content] of options.filesAfterTurn) {
    const target = inside(root, file, access);
    if (!target) continue;
    if (content === null) {
      if (access.kindOf(target) === 'file') access.remove(target);
    } else {
      access.mkdirp(access.path.dirname(target));
      access.writeFileAtomic(target, Buffer.from(content, 'utf8'));
    }
  }
  return worktree;
}
