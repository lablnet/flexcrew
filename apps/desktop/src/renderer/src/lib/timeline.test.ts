import { describe, expect, it } from 'vitest';
import type { TimelineTurn } from '@flexcrew/core/services/timeline/timeline.js';
import { changeLabel, forkDisabledReason, turnFilesLabel, turnTime } from './timeline.js';

const turn: TimelineTurn = { index: 0, title: 'Add a file', startedAt: '2026-01-01T10:30:00.000Z', files: ['a.txt'] };

describe('timeline view rules', () => {
  it('labels a turn\'s files', () => {
    expect(turnFilesLabel(turn)).toBe('a.txt');
    expect(turnFilesLabel({ ...turn, files: ['a', 'b'] })).toBe('2 files');
    expect(turnFilesLabel({ ...turn, files: [] })).toBe('No file changes');
    expect(turnFilesLabel({ ...turn, files: null })).toBe('Changes not recorded');
  });
  it('shows a time only when it is known', () => {
    expect(turnTime(turn, 'en-US')).toMatch(/Jan 1/);
    expect(turnTime({ ...turn, startedAt: undefined })).toBe('');
    expect(turnTime({ ...turn, startedAt: 'nonsense' })).toBe('');
  });
  it('explains why a fork is not offered', () => {
    expect(forkDisabledReason(turn, undefined, false)).toBeNull();
    expect(forkDisabledReason(turn, undefined, true)).toContain('Wait');
    expect(forkDisabledReason(turn, 'Needs Git.', false)).toBe('Needs Git.');
    expect(forkDisabledReason({ ...turn, forkProblem: 'Too far back.' }, undefined, false)).toBe('Too far back.');
  });
  it('labels a change', () => {
    expect(changeLabel({ path: 'a', status: 'added', before: null, after: 'x', additions: 1, deletions: 0 })).toBe('Added · +1 −0');
    expect(changeLabel({ path: 'a', status: 'deleted', before: 'x', after: null, additions: 0, deletions: 1 })).toBe('Deleted · +0 −1');
  });
});
