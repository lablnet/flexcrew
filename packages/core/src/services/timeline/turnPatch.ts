import { unifiedDiff } from '../../utils/diff.js';
import type { TurnFileChange } from './timeline.js';

/** One turn's file changes as a unified diff that `git apply` reads (a new file diffs from /dev/null, a deleted one to /dev/null). */
export function turnChangesAsPatch(changes: readonly TurnFileChange[]): string {
  return changes
    .map(change => {
      // The diff library repeats the file name in both header lines; the usual headers are written instead.
      const body = unifiedDiff(change.before ?? '', change.after ?? '', change.path, change.path).split('\n').slice(2);
      return [`--- ${change.before === null ? '/dev/null' : `a/${change.path}`}`, `+++ ${change.after === null ? '/dev/null' : `b/${change.path}`}`, ...body].join('\n');
    })
    .join('\n');
}
