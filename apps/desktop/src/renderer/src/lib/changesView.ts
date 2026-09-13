/** Display helpers for the Changes pane. */
import type { FileChange, SessionChanges } from '@flexcrew/core/services/review/changes.js';

export function changeStatusLabel(status: FileChange['status']): string {
  return status === 'added' ? 'New' : status === 'deleted' ? 'Deleted' : 'Changed';
}

export const CHANGE_STATUS_CLASS: Record<FileChange['status'], string> = {
  added: 'text-emerald-400',
  modified: 'text-amber-300',
  deleted: 'text-red-400',
};

/** One line above the file list: how much changed, and against what. */
export function changesSummary(changes: SessionChanges): string {
  if (changes.files.length === 0) return `Nothing has changed since ${changes.base}.`;
  const additions = changes.files.reduce((sum, file) => sum + file.additions, 0);
  const deletions = changes.files.reduce((sum, file) => sum + file.deletions, 0);
  const count = changes.files.length + changes.moreFiles;
  return `${count} file${count === 1 ? '' : 's'} changed since ${changes.base}: +${additions} −${deletions}` +
    (changes.moreFiles ? ` (${changes.moreFiles} more not shown)` : '');
}

/** Why a file's contents are not shown, in plain words. */
export function omittedReason(file: FileChange): string | null {
  if (file.omitted === 'binary') return 'This is not a text file, so its contents are not shown.';
  if (file.omitted === 'too-large') return 'This file is too large to show here.';
  return null;
}

/** What the revert button does for this file. */
export function revertLabel(file: FileChange): string {
  return file.status === 'added' ? 'Delete this new file' : file.status === 'deleted' ? 'Bring this file back' : 'Undo changes to this file';
}
