import { describe, expect, it } from 'vitest';
import { recordingStatus, reviewProblem, skillNameOf } from './skillRecorder.js';

const good = '---\nname: weekly-report\ndescription: Builds it.\n---\n1. Do it';

describe('reviewProblem', () => {
  it('accepts a complete skill', () => expect(reviewProblem(good)).toBeNull());
  it('says what is missing', () => {
    expect(reviewProblem('1. just steps')).toMatch(/header/);
    expect(reviewProblem(good.replace('weekly-report', 'Bad Name'))).toMatch(/lowercase/);
    expect(reviewProblem('---\nname: a-b\n---\nsteps')).toMatch(/description/);
    expect(reviewProblem('---\nname: a-b\ndescription: x\n---\n')).toMatch(/steps/);
  });
  it('reads a quoted name', () => expect(skillNameOf('---\nname: "my-skill"\n---\n')).toBe('my-skill'));
});

describe('recordingStatus', () => {
  const base = { phase: 'recording' as const, elapsedMs: 65_000, frames: 1, notes: 2, currentApp: 'Sheets', truncated: false };
  it('summarises a recording', () => expect(recordingStatus(base)).toBe('1m 05s · 1 screenshot · 2 notes · Sheets'));
  it('says when a private window is in front', () => expect(recordingStatus({ ...base, currentApp: null })).toContain('not recorded'));
  it('is quiet when idle and busy while drafting', () => {
    expect(recordingStatus({ ...base, phase: 'idle' })).toBe('');
    expect(recordingStatus({ ...base, phase: 'drafting' })).toMatch(/Writing/);
  });
});
