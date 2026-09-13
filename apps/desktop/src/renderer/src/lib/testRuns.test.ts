import { describe, expect, it } from 'vitest';
import type { TestRunState } from '@flexcrew/core/services/testing/testRunManager.js';
import { formatDuration, resolveFailurePath, testRunView } from './testRuns.js';

const state = (over: Partial<TestRunState>): TestRunState => ({ owner: 'c', history: [], status: 'idle', report: null, tail: '', ...over });

describe('testRunView', () => {
  it('starts idle and offers Run only when a command exists', () => {
    expect(testRunView(null, true)).toMatchObject({ headline: 'No tests run yet', canRun: true, canStop: false, tone: 'quiet' });
    expect(testRunView(null, false).canRun).toBe(false);
  });

  it('shows a running run with Stop and no Run', () => {
    expect(testRunView(state({ status: 'running', command: { name: 'test', command: 'npm test' } }), true)).toMatchObject({ headline: 'Running… · test', canRun: false, canStop: true, tone: 'busy' });
  });

  it('turns the report into counts and failed tests with file and line', () => {
    const view = testRunView(state({
      status: 'failed', startedAt: 1000, finishedAt: 43_000, command: { name: 'test', command: 'npm test' },
      report: { format: 'tap', passed: 5, failed: 3, skipped: 0, failures: [{ name: 'adds', message: 'expected 1 to be 2', file: 'src/a.test.ts', line: 12 }] },
    }), true);
    expect(view).toMatchObject({ tone: 'bad', headline: 'Failed · test · 42 s', counts: '3 failed, 5 passed', hiddenFailures: 2 });
    expect(view.failures).toHaveLength(1);
    expect(view.failures[0]).toMatchObject({ file: 'src/a.test.ts', line: 12, summary: 'Test failed: adds' });
  });

  it('keeps the raw tail and message when nothing could be read', () => {
    expect(testRunView(state({ status: 'error', tail: 'boom', message: 'spawn failed' }), true)).toMatchObject({ tone: 'bad', rawTail: 'boom', message: 'spawn failed', counts: null, failures: [] });
  });
});

describe('formatDuration', () => {
  it('writes seconds and minutes, and nothing without both times', () => {
    expect(formatDuration(0, 5000)).toBe('5 s');
    expect(formatDuration(0, 185_000)).toBe('3 min 5 s');
    expect(formatDuration(1000, undefined)).toBe('');
    expect(formatDuration(5000, 1000)).toBe('');
  });
});

describe('resolveFailurePath', () => {
  it('joins a relative path to the project and refuses anything outside it', () => {
    expect(resolveFailurePath('/p/app', 'src/a.test.ts')).toBe('/p/app/src/a.test.ts');
    expect(resolveFailurePath('/p/app', './src/../src/a.ts')).toBe('/p/app/src/a.ts');
    expect(resolveFailurePath('/p/app', '/p/app/x.ts')).toBe('/p/app/x.ts');
    expect(resolveFailurePath('/p/app', '../other/x.ts')).toBeNull();
    expect(resolveFailurePath('/p/app', '/etc/passwd')).toBeNull();
    expect(resolveFailurePath('/p/app', 'tests')).toBeNull();
    expect(resolveFailurePath(null, 'a.ts')).toBeNull();
    expect(resolveFailurePath('/p/app', '/p/app')).toBeNull();
  });
});

describe('test history', () => {
  it('describes earlier runs one line each', () => {
    const view = testRunView(state({ status: 'passed', history: [
      { name: 'test', status: 'passed', startedAt: 0, durationMs: 4000, passed: 5, failed: 0 },
      { name: 'test', status: 'failed', startedAt: 0, durationMs: 65000, passed: 3, failed: 2 },
    ] }), true);
    expect(view.history[1]).toEqual({ label: 'Failed · test · 2 failed, 3 passed · 1 min 5 s', tone: 'bad' });
  });
});

