import { unifiedDiff } from '../../utils/diff.js';
import type { SessionChanges } from './changes.js';

/** Largest diff handed to the review model; the rest is cut and the cut is stated. */
export const MAX_REVIEW_DIFF_CHARS = 60_000;

/** The chat's changes as one unified diff, bounded. Files without shown contents are named only. */
export function changesAsDiff(changes: SessionChanges, maxChars = MAX_REVIEW_DIFF_CHARS): string {
  const parts = changes.files.map(file => {
    if (file.omitted) return `# ${file.path}: ${file.status} (${file.omitted === 'binary' ? 'binary file' : 'too large to show'})`;
    // The diff library repeats the file name in both header lines; write the usual headers instead.
    const body = unifiedDiff(file.before ?? '', file.after ?? '', file.path, file.path).split('\n').slice(2);
    return [`--- ${file.before === null ? '/dev/null' : `a/${file.path}`}`, `+++ ${file.after === null ? '/dev/null' : `b/${file.path}`}`, ...body].join('\n');
  });
  return boundDiff(parts.join('\n'), maxChars);
}

export function boundDiff(diff: string, maxChars = MAX_REVIEW_DIFF_CHARS): string {
  return diff.length <= maxChars ? diff : `${diff.slice(0, maxChars)}\n# … diff cut here: ${diff.length - maxChars} more characters were not reviewed`;
}
