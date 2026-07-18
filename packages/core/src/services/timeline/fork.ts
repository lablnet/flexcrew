/**
 * "Fork from here": a new worktree that holds the project as it was right after a turn. It starts
 * at the source folder's current commit, receives the source's uncommitted work, and then the
 * corrections from `filesAfterTurn`. The source folder is only read.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { git } from '../worktree/git.js';
import { createSessionWorktree, type SessionWorktree } from '../worktree/sessionWorktrees.js';

export class ForkError extends Error {}

/** A repository-relative path that stays inside the folder and outside FlexCrew's and Git's own data. */
function safeRelative(file: string): string | null {
  if (!file || path.isAbsolute(file) || file.includes('\0')) return null;
  const normal = path.normalize(file);
  if (normal.startsWith('..') || normal.split(path.sep).some(part => part === '..' || part === '.git')) return null;
  if (normal.split(path.sep)[0] === '.flexcrew') return null;
  return normal;
}

/** Resolve `file` inside `root`, refusing a path whose existing parents leave it through a symlink. */
function inside(root: string, file: string): string | null {
  const relative = safeRelative(file);
  if (!relative) return null;
  const target = path.join(root, relative);
  let parent = path.dirname(target);
  while (!fs.existsSync(parent)) parent = path.dirname(parent);
  const real = fs.realpathSync(parent);
  return real === root || real.startsWith(root + path.sep) ? target : null;
}

/** Paths with uncommitted changes in `folder`, untracked files included (ignored files are not). */
export function uncommittedPaths(folder: string): string[] {
  const status = git(folder, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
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
}

/** Create the fork's worktree. Throws `ForkError` in words for the user; never changes `sourceFolder`. */
export function createForkWorktree(options: ForkOptions): SessionWorktree {
  const source = fs.realpathSync(options.sourceFolder);
  const head = git(source, ['rev-parse', '--verify', 'HEAD^{commit}']);
  if (!head.ok) throw new ForkError('Forking needs a Git repository with at least one commit.');
  const changed = uncommittedPaths(source);

  let worktree: SessionWorktree;
  try {
    worktree = createSessionWorktree({ folder: source, sessionName: options.sessionName, branchPrefix: options.branchPrefix, startPoint: head.stdout.trim(), now: options.now });
  } catch (error) {
    throw new ForkError(error instanceof Error ? error.message : String(error));
  }
  const root = worktree.path;

  // 1. The source's uncommitted work, byte for byte.
  for (const file of changed) {
    const relative = safeRelative(file.replace(/\/$/, ''));
    const target = relative ? inside(root, relative) : null;
    if (!relative || !target) continue;
    const from = path.join(source, relative);
    const stat = fs.lstatSync(from, { throwIfNoEntry: false });
    if (stat?.isFile()) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(from, target);
      fs.chmodSync(target, stat.mode & 0o777);
    } else if (!stat) {
      fs.rmSync(target, { force: true });
    }
    // Symlinks and folders are left as the commit has them.
  }

  // 2. Undo what later turns changed.
  for (const [file, content] of options.filesAfterTurn) {
    const target = inside(root, file);
    if (!target) continue;
    if (content === null) {
      if (fs.lstatSync(target, { throwIfNoEntry: false })?.isFile()) fs.rmSync(target, { force: true });
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, content);
    }
  }
  return worktree;
}
