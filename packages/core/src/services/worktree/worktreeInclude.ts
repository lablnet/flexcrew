/**
 * `.worktreeinclude`: files Git ignores (an `.env`, a local config) that a new worktree still
 * needs. One path or pattern per line, relative to the repository; `#` starts a comment.
 * Only files that are both listed there and ignored by Git are copied, and never anything
 * outside the repository or inside another worktree.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { git } from './git.js';
import { WORKTREES_DIR } from './worktreeNames.js';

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

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/**
 * Copy the ignored files named by `.worktreeinclude` from the repository into a new worktree.
 * Returns the repository-relative paths that were copied. Missing file: nothing to do.
 */
export function copyIncludedFiles(repoRoot: string, worktreeRoot: string): string[] {
  let patterns: string[];
  try {
    patterns = parseWorktreeInclude(fs.readFileSync(path.join(repoRoot, WORKTREE_INCLUDE_FILE), 'utf8'));
  } catch {
    return [];
  }
  if (patterns.length === 0) return [];

  // Ask Git itself which ignored, untracked files match: it knows the repository's ignore rules.
  const listed = git(repoRoot, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', ...patterns]);
  if (!listed.ok) return [];

  const copied: string[] = [];
  const worktreesRoot = path.join(repoRoot, WORKTREES_DIR);
  for (const relative of listed.stdout.split('\0').filter(Boolean)) {
    if (copied.length >= MAX_FILES) break;
    const source = path.join(repoRoot, relative);
    const target = path.join(worktreeRoot, relative);
    if (!isInside(repoRoot, source) || !isInside(worktreeRoot, target) || source.startsWith(worktreesRoot + path.sep)) continue;
    try {
      const stat = fs.lstatSync(source);
      // Regular files only: a symlink could point anywhere.
      if (!stat.isFile() || stat.size > MAX_FILE_BYTES || fs.existsSync(target)) continue;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(source, target, fs.constants.COPYFILE_EXCL);
      copied.push(relative.split(path.sep).join('/'));
    } catch {
      // A file that cannot be read is skipped; the worktree is still usable.
    }
  }
  return copied;
}
