import { describe, expect, it } from 'vitest';
import type { CandidateReport } from '@flexcrew/core/services/race/raceGroup.js';
import { candidateSummary, formatElapsed, modelName, raceStartProblem, toggleRaceModel } from './race.js';

const candidate: CandidateReport = { sessionName: 'code-1', model: 'openai:gpt-a', state: 'working', filesChanged: 0, additions: 0, deletions: 0, tokens: 0, costUsd: 0, tests: null, testsRunning: false, exists: true, kept: false };

describe('race view rules', () => {
  it('toggles models and stops at the cap', () => {
    expect(toggleRaceModel([], 'a', 2)).toEqual(['a']);
    expect(toggleRaceModel(['a', 'b'], 'c', 2)).toEqual(['a', 'b']);
    expect(toggleRaceModel(['a', 'b'], 'a', 2)).toEqual(['b']);
  });
  it('says why a race cannot start', () => {
    expect(raceStartProblem(['a', 'b'], 'do it', 'Not a Git repository.')).toBe('Not a Git repository.');
    expect(raceStartProblem(['a'], 'do it', undefined)).toContain('at least 2');
    expect(raceStartProblem(['a', 'b'], '  ', undefined)).toBe('Write the task.');
    expect(raceStartProblem(['a', 'b'], '/clear', undefined)).toContain('not a command');
    expect(raceStartProblem(['a', 'b'], 'do it', undefined)).toBeNull();
  });
  it('summarizes a candidate', () => {
    expect(candidateSummary(candidate)).toEqual({ state: 'Working', changes: 'No changes yet', cost: '—', time: '—', tests: 'No test run' });
    expect(candidateSummary({ ...candidate, state: 'finished', filesChanged: 1, additions: 4, deletions: 2, tokens: 1500, costUsd: 0.0123 })).toEqual({ state: 'Finished', changes: '1 file · +4 −2', cost: '1,500 tokens · $0.012', time: '—', tests: 'No test run' });
    expect(candidateSummary({ ...candidate, state: 'waiting' }).state).toBe('Needs your answer');
    expect(candidateSummary({ ...candidate, kept: true }).state).toBe('Kept');
    expect(candidateSummary({ ...candidate, exists: false }).state).toBe('Deleted');
    expect(modelName('openai:gpt-a')).toBe('gpt-a');
  });
});

describe('elapsed time', () => {
  it('is short, rounded, and a dash when unknown', () => {
    expect(formatElapsed(0)).toBe('0s');
    expect(formatElapsed(42_400)).toBe('42s');
    expect(formatElapsed(185_000)).toBe('3m 05s');
    expect(formatElapsed(3_660_000)).toBe('1h 01m');
    for (const bad of [null, undefined, NaN, -5]) expect(formatElapsed(bad as never)).toBe('—');
  });
});
