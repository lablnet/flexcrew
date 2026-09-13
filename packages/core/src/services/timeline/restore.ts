/**
 * "Restore files to here": put the files that later turns changed back as they were right after a
 * turn. The chat's conversation is not touched. Nothing is lost: every file that is replaced or
 * removed is first copied to `<folder>/.flexcrew/rewind-backups/<time>/`. Works on this computer or
 * on another machine through a `RepoAccess`.
 */
import { excludeFromGitStatus } from '../git/excludeEntry.js';
import { localRepoAccess, type RepoAccess } from '../remote/repoAccess.js';
import { inside, safeRelative } from './fork.js';

export interface RestoreResult {
  /** Files written back as they were. */
  restored: string[];
  /** Files that did not exist after the turn and were removed. */
  removed: string[];
  /** Files left alone (already as wanted, or a path that may not be touched). */
  skipped: string[];
  /** Where the replaced files were saved; null when nothing was replaced. */
  backup: string | null;
}

export interface RestoreOptions {
  folder: string;
  /** From `filesAfterTurn`: content right after the turn, or null when the file did not exist. */
  filesAfterTurn: ReadonlyMap<string, string | null>;
  access?: RepoAccess;
  now?: () => Date;
}

/** Name of a backup folder: sortable, no characters a file system dislikes. */
export function backupFolderName(now: Date): string {
  return now.toISOString().replace(/[:.]/g, '-');
}

/** How many restore backups are kept; older ones are deleted after a restore. */
export const KEEP_REWIND_BACKUPS = 10;

/** Delete the oldest backup folders beyond `keep` (names sort by time). Never throws: a backup that stays is only disk space. */
export function pruneRewindBackups(root: string, access: RepoAccess, keep = KEEP_REWIND_BACKUPS): string[] {
  const base = access.path.join(root, '.flexcrew', 'rewind-backups');
  const removed: string[] = [];
  try {
    const names = access.listDir(base).filter(name => /^[0-9T-]+Z?$/.test(name)).sort();
    for (const name of names.slice(0, Math.max(0, names.length - keep))) {
      access.removeTree(access.path.join(base, name));
      removed.push(name);
    }
  } catch {
    // Nothing to prune, or the machine cannot be reached right now.
  }
  return removed;
}

export function restoreFilesAfterTurn(options: RestoreOptions): RestoreResult {
  const access = options.access ?? localRepoAccess;
  const root = access.realpath(options.folder);
  const backupRoot = access.path.join(root, '.flexcrew', 'rewind-backups', backupFolderName((options.now ?? (() => new Date()))()));
  const result: RestoreResult = { restored: [], removed: [], skipped: [], backup: null };

  for (const [file, wanted] of options.filesAfterTurn) {
    const relative = safeRelative(file, access);
    const target = relative ? inside(root, relative, access) : null;
    if (!relative || !target) { result.skipped.push(file); continue; }
    const kind = access.kindOf(target);
    // Only plain files are replaced; a symlink or folder in the way is left for the user.
    if (kind !== null && kind !== 'file') { result.skipped.push(file); continue; }
    const current = kind === 'file' ? access.readFile(target) : null;
    if (current === null && wanted === null) { result.skipped.push(file); continue; }
    if (current !== null && wanted !== null && current.equals(Buffer.from(wanted, 'utf8'))) { result.skipped.push(file); continue; }
    if (current !== null) {
      const copy = access.path.join(backupRoot, relative);
      access.mkdirp(access.path.dirname(copy));
      access.writeFileAtomic(copy, current);
      result.backup = backupRoot;
    }
    if (wanted === null) {
      access.remove(target);
      result.removed.push(file);
    } else {
      access.mkdirp(access.path.dirname(target));
      access.writeFileAtomic(target, Buffer.from(wanted, 'utf8'));
      result.restored.push(file);
    }
  }
  if (result.backup) {
    excludeFromGitStatus(access, root, '/.flexcrew/rewind-backups/');
    pruneRewindBackups(root, access);
  }
  return result;
}
