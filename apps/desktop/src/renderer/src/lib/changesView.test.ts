import { describe, expect, it } from 'vitest';
import type { FileChange, SessionChanges } from '@flexcrew/core/services/review/changes.js';
import { changeStatusLabel, changesSummary, omittedReason, revertLabel } from './changesView.js';

const file = (over: Partial<FileChange>): FileChange => ({ path: 'a.ts', status: 'modified', before: 'a', after: 'b', additions: 1, deletions: 1, revision: 'r', ...over });
const changes = (files: FileChange[], moreFiles = 0): SessionChanges => ({ source: 'git', base: 'the last commit', files, moreFiles });

describe('changes view', () => {
  it('summarises what changed', () => {
    expect(changesSummary(changes([]))).toBe('Nothing has changed since the last commit.');
    expect(changesSummary(changes([file({ additions: 3, deletions: 1 })]))).toBe('1 file changed since the last commit: +3 −1');
    expect(changesSummary(changes([file({}), file({ path: 'b.ts', additions: 10, deletions: 0 })], 4))).toBe('6 files changed since the last commit: +11 −1 (4 more not shown)');
  });

  it('labels files and the revert action by what happened to them', () => {
    expect(['added', 'modified', 'deleted'].map(s => changeStatusLabel(s as FileChange['status']))).toEqual(['New', 'Changed', 'Deleted']);
    expect(revertLabel(file({ status: 'added' }))).toBe('Delete this new file');
    expect(revertLabel(file({ status: 'deleted' }))).toBe('Bring this file back');
    expect(revertLabel(file({}))).toBe('Undo changes to this file');
  });

  it('explains files whose contents are not shown', () => {
    expect(omittedReason(file({ omitted: 'binary' }))).toMatch(/not a text file/);
    expect(omittedReason(file({ omitted: 'too-large' }))).toMatch(/too large/);
    expect(omittedReason(file({}))).toBeNull();
  });
});
