/**
 * What a chat changed, as one before/after pair per file, for the Changes pane.
 *
 * - In a Git folder the changes are the difference between a base commit and the files on disk:
 *   the worktree's starting commit for a chat that has one, otherwise `HEAD` (uncommitted work).
 * - In any other folder they come from the edit snapshots: the oldest recorded contents of each
 *   file the agent touched, against what is on disk now.
 *
 * Read-only apart from `revertFileChange`, which puts one file back to its "before" state and
 * refuses when the file no longer matches what the user was shown.
 */
import { createHash } from 'node:crypto';
import type { EditSnapshot } from '../agent/editSnapshotStore.js';
import { localRepoAccess, type RepoAccess } from '../remote/repoAccess.js';

export const CHANGE_LIMITS = {
  /** Files listed; more are counted but not loaded. */
  files: 300,
  /** Largest file whose contents are loaded for the diff. */
  fileBytes: 1024 * 1024,
} as const;

export type FileChangeStatus = 'added' | 'modified' | 'deleted';

export interface FileChange {
  /** Path relative to the chat's folder, with forward slashes. */
  path: string;
  status: FileChangeStatus;
  /** Contents before the chat's changes; null when the file did not exist. */
  before: string | null;
  /** Contents on disk now; null when the file was deleted. */
  after: string | null;
  /** Lines added and removed (0 when the contents are not shown). */
  additions: number;
  deletions: number;
  /** Why the contents are not shown (binary or too large), if so. */
  omitted?: 'binary' | 'too-large';
  /** Hash of the file on disk now ('' when deleted); a revert must name it. */
  revision: string;
}

export interface SessionChanges {
  source: 'git' | 'snapshots';
  /** Short name of what the changes are measured against. */
  base: string;
  files: FileChange[];
  /** Changed files beyond the limit that were left out. */
  moreFiles: number;
}

const toPosix = (access: RepoAccess, file: string) => file.split(access.path.sep).join('/');
const hashOf = (bytes: Buffer | null) => (bytes ? createHash('sha256').update(bytes).digest('hex') : '');

function isInside(access: RepoAccess, root: string, candidate: string): boolean {
  const relative = access.path.relative(root, candidate);
  return !!relative && !relative.startsWith('..') && !access.path.isAbsolute(relative);
}

function readDisk(access: RepoAccess, root: string, relative: string): Buffer | null {
  const full = access.path.join(root, relative);
  try {
    // A symlink is not followed: its target may be anywhere.
    if (access.kindOf(full) !== 'file') return null;
    return access.sizeOf(full) > CHANGE_LIMITS.fileBytes ? Buffer.alloc(CHANGE_LIMITS.fileBytes + 1) : access.readFile(full);
  } catch {
    return null;
  }
}

/** Count added and removed lines with a longest-common-subsequence over lines (bounded input). */
export function countLineChanges(before: string, after: string): { additions: number; deletions: number } {
  // A final newline ends the last line; it does not start another one.
  const lines = (text: string) => (text === '' ? [] : (text.endsWith('\n') ? text.slice(0, -1) : text).split('\n'));
  const a = lines(before);
  const b = lines(after);
  // Trim the common start and end first: most edits touch a small part of a file.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; }
  const rows = endA - start;
  const cols = endB - start;
  if (rows === 0 || cols === 0) return { additions: cols, deletions: rows };
  // Very large middles are reported as fully replaced rather than computed.
  if (rows * cols > 4_000_000) return { additions: cols, deletions: rows };
  let previous = new Uint32Array(cols + 1);
  for (let i = 0; i < rows; i += 1) {
    const current = new Uint32Array(cols + 1);
    for (let j = 0; j < cols; j += 1) {
      current[j + 1] = a[start + i] === b[start + j] ? previous[j]! + 1 : Math.max(previous[j + 1]!, current[j]!);
    }
    previous = current;
  }
  const common = previous[cols]!;
  return { additions: cols - common, deletions: rows - common };
}

function buildChange(access: RepoAccess, relative: string, before: Buffer | null, after: Buffer | null): FileChange | null {
  if (before && after && before.equals(after)) return null;
  if (!before && !after) return null;
  const status: FileChangeStatus = !before ? 'added' : !after ? 'deleted' : 'modified';
  const base = { path: toPosix(access, relative), status, revision: hashOf(after) };
  const tooLarge = (before?.length ?? 0) > CHANGE_LIMITS.fileBytes || (after?.length ?? 0) > CHANGE_LIMITS.fileBytes;
  if (tooLarge) return { ...base, before: null, after: null, additions: 0, deletions: 0, omitted: 'too-large' };
  if (before?.includes(0) || after?.includes(0)) return { ...base, before: null, after: null, additions: 0, deletions: 0, omitted: 'binary' };
  const beforeText = before ? before.toString('utf8') : null;
  const afterText = after ? after.toString('utf8') : null;
  return { ...base, before: beforeText, after: afterText, ...countLineChanges(beforeText ?? '', afterText ?? '') };
}

function finish(source: SessionChanges['source'], base: string, changes: FileChange[], total: number): SessionChanges {
  return { source, base, files: changes.sort((x, y) => x.path.localeCompare(y.path)), moreFiles: Math.max(0, total - changes.length) };
}

/** Changes in a Git folder against `baseCommit` (default: `HEAD`), including untracked files. */
export function gitChanges(folder: string, baseCommit?: string, access: RepoAccess = localRepoAccess): SessionChanges | null {
  const { git, gitBytes } = access;
  const root = access.repositoryRoot(folder);
  if (!root) return null;
  const base = baseCommit ?? 'HEAD';
  if (!git(root, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]).ok) return null;

  // Paths relative to the chat's folder only (a chat may work in a subfolder of the repository).
  const prefix = access.path.relative(root, access.realpath(folder));
  const scope = prefix ? [prefix] : [];
  const tracked = git(root, ['diff', '--name-only', '-z', '--no-renames', base, '--', ...scope]);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard', '-z', '--', ...scope]);
  if (!tracked.ok || !untracked.ok) return null;
  const paths = [...new Set([...tracked.stdout.split('\0'), ...untracked.stdout.split('\0')].filter(Boolean))].sort();

  const changes: FileChange[] = [];
  for (const repoPath of paths) {
    if (changes.length >= CHANGE_LIMITS.files) break;
    // Null when the file did not exist at the base commit.
    const shown = gitBytes(root, ['show', `${base}:${repoPath}`]);
    const change = buildChange(access, prefix ? access.path.relative(prefix, repoPath) : repoPath, shown, readDisk(access, root, repoPath));
    if (change) changes.push(change);
  }
  const label = baseCommit ? `commit ${baseCommit.slice(0, 8)}` : 'the last commit';
  return finish('git', label, changes, paths.length);
}

/** Changes in a folder without Git: each touched file's oldest snapshot against the disk. */
export function snapshotChanges(folder: string, snapshots: readonly EditSnapshot[], access: RepoAccess = localRepoAccess): SessionChanges {
  const root = access.realpath(folder);
  // Oldest first: the first time a file appears is how it looked before the chat changed it.
  const original = new Map<string, Buffer | null>();
  for (const snapshot of [...snapshots].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    const legacyMissing = snapshot.missingFiles === undefined;
    for (const [file, content] of Object.entries(snapshot.files ?? {})) {
      if (original.has(file)) continue;
      original.set(file, legacyMissing && content === '' ? null : Buffer.from(content, 'utf8'));
    }
    for (const file of snapshot.missingFiles ?? []) if (!original.has(file)) original.set(file, null);
  }

  const changes: FileChange[] = [];
  let total = 0;
  for (const [file, before] of original) {
    const full = access.path.resolve(root, file);
    if (!isInside(access, root, full)) continue;
    const relative = access.path.relative(root, full);
    const change = buildChange(access, relative, before, readDisk(access, root, relative));
    if (!change) continue;
    total += 1;
    if (changes.length < CHANGE_LIMITS.files) changes.push(change);
  }
  return finish('snapshots', 'the start of this chat', changes, total);
}

/** The chat's changes: from Git when the folder is a repository, otherwise from edit snapshots. */
export function sessionChanges(options: { folder: string; baseCommit?: string; snapshots(): readonly EditSnapshot[]; access?: RepoAccess }): SessionChanges {
  const access = options.access ?? localRepoAccess;
  return gitChanges(options.folder, options.baseCommit, access) ?? snapshotChanges(options.folder, options.snapshots(), access);
}

export type RevertResult =
  | { status: 'reverted' }
  /** The file changed after it was shown; nothing was written. */
  | { status: 'stale' };

/**
 * Put one file back to its "before" state (reject the change). `change` is what the user was
 * shown: the file is only touched if it still has that revision, and only inside `folder`.
 */
export function revertFileChange(folder: string, change: Pick<FileChange, 'path' | 'before' | 'revision' | 'omitted'>, access: RepoAccess = localRepoAccess): RevertResult {
  if (change.omitted) throw new Error('This file is not shown here, so it cannot be reverted here.');
  if (typeof change.path !== 'string' || !change.path || change.path.includes('\0')) throw new Error('Invalid file.');
  const root = access.realpath(folder);
  const full = access.path.resolve(root, change.path);
  if (!isInside(access, root, full)) throw new Error('This file is outside the chat\'s folder.');
  // The folder that holds the file must really be inside too (no symlinked directory on the way).
  let parent = access.path.dirname(full);
  while (!access.exists(parent)) parent = access.path.dirname(parent);
  const realParent = access.realpath(parent);
  if (realParent !== root && !isInside(access, root, realParent)) throw new Error('This file is outside the chat\'s folder.');

  const kind = access.kindOf(full);
  if (kind && kind !== 'file') throw new Error('Only regular files can be reverted.');
  const current = kind ? access.readFile(full) : null;
  if (hashOf(current) !== change.revision) return { status: 'stale' };

  if (change.before === null) {
    if (current) access.remove(full);
    return { status: 'reverted' };
  }
  access.mkdirp(access.path.dirname(full));
  access.writeFileAtomic(full, Buffer.from(change.before, 'utf8'));
  return { status: 'reverted' };
}
