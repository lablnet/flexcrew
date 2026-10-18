/** What a file system event means for the index. */
export type ChangeKind =
  /** Nothing the index could contain: a hidden or generated path. */
  | 'ignore'
  /** A `.gitignore` changed, which can change the answer for any file: check everything. */
  | 'rules'
  /** One path to look at: a source file, or a directory that came or went. */
  | 'path';

const GENERATED_DIRECTORIES = new Set(['node_modules', 'dist', 'build']);

/** The path as the index names it: forward slashes, no leading `./`. */
export function normalizeChangedPath(relative: string): string {
  return relative.replace(/\\/g, '/').replace(/^\.\//, '');
}

/**
 * Sort an event's path (relative to the project root) into what it can affect. Discovery skips
 * every hidden entry and the generated folders, so an event inside one can never change the
 * index, and a git operation's flood of `.git` events costs nothing.
 */
export function classifyChange(relative: string): ChangeKind {
  const parts = normalizeChangedPath(relative).split('/').filter(Boolean);
  if (!parts.length) return 'rules';
  if (parts[parts.length - 1] === '.gitignore') return 'rules';
  return parts.some(part => part.startsWith('.') || GENERATED_DIRECTORIES.has(part)) ? 'ignore' : 'path';
}
