import type { IndexedFile } from '../types.js';

/**
 * A file whose modification time is this close to the moment it was read cannot be trusted by its
 * stat alone: an edit in the same timestamp tick, with the same size, would look unchanged. Two
 * seconds covers the coarsest file system in use (FAT).
 */
export const RACY_WINDOW_MS = 2_000;

/**
 * Whether a file's stat proves its content is the content the index read. True only when size
 * and modification time match and the file had already been still for longer than the racy window
 * when it was read: then any later edit must carry a different time. Anything else is not proof,
 * and the caller reads and hashes the file, which is always correct, only slower.
 */
export function statUnchanged(file: Pick<IndexedFile, 'size' | 'mtimeMs' | 'indexedAt'>, stat: { size: number; mtimeMs: number }): boolean {
  return file.size === stat.size && file.mtimeMs === stat.mtimeMs && file.mtimeMs < file.indexedAt - RACY_WINDOW_MS;
}
