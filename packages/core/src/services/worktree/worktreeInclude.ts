/**
 * `.worktreeinclude`: files Git ignores (an `.env`, a local config) that a new worktree still
 * needs. One path or pattern per line, relative to the repository; `#` starts a comment.
 * Only files that are both listed there and ignored by Git are copied, and never anything
 * outside the repository or inside another worktree.
 */
import { localRepoAccess, type RepoAccess } from '../review/repoAccess.js';
import { WORKTREES_PARTS } from './worktreeNames.js';

export const WORKTREE_INCLUDE_FILE = '.worktreeinclude';
const MAX_FILES = 200;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** The patterns of a `.worktreeinclude` file: comments, blanks and unsafe entries dropped. */
export function parseWorktreeInclude(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .map(line => line.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, ''))
    // No absolute paths, no climbing out, no negation: this file can only add files.
    .filter(line => line && !line.startsWith('/') && !/^[A-Za-z]:/.test(line) && !line.startsWith('!') && !line.split('/').includes('..'));
}

function isInside(access: RepoAccess, root: string, candidate: string): boolean {
  const relative = access.path.relative(root, candidate);
  return !!relative && !relative.startsWith('..') && !access.path.isAbsolute(relative);
}

/**
 * Copy the ignored files named by `.worktreeinclude` from the repository into a new worktree.
 * Returns the repository-relative paths that were copied. Missing file: nothing to do.
 */
export function copyIncludedFiles(repoRoot: string, worktreeRoot: string, access: RepoAccess = localRepoAccess): string[] {
  let patterns: string[];
  try {
    const file = access.path.join(repoRoot, WORKTREE_INCLUDE_FILE);
    if (access.kindOf(file) !== 'file') return [];
    patterns = parseWorktreeInclude(access.readFile(file).toString('utf8'));
  } catch {
    return [];
  }
  if (patterns.length === 0) return [];

  // Ask Git itself which ignored, untracked files match: it knows the repository's ignore rules.
  const listed = access.git(repoRoot, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...patterns]);
  if (!listed.ok) return [];

  const copied: string[] = [];
  const worktreesRoot = access.path.join(repoRoot, ...WORKTREES_PARTS);
  for (const relative of listed.stdout.split('\0').filter(Boolean)) {
    if (copied.length >= MAX_FILES) break;
    const source = access.path.join(repoRoot, relative);
    const target = access.path.join(worktreeRoot, relative);
    if (!isInside(access, repoRoot, source) || !isInside(access, worktreeRoot, target) || source.startsWith(worktreesRoot + access.path.sep)) continue;
    try {
      // Regular files only: a symlink could point anywhere.
      if (access.kindOf(source) !== 'file' || access.sizeOf(source) > MAX_FILE_BYTES || access.exists(target)) continue;
      access.mkdirp(access.path.dirname(target));
      if (access.copyFileExclusive(source, target)) copied.push(relative.split(access.path.sep).join('/'));
    } catch {
      // A file that cannot be read is skipped; the worktree is still usable.
    }
  }
  return copied;
}
