import { describe, it, expect, beforeEach } from 'vitest';
import {
  getSubagentStatus,
  setSubagentRunning,
  setSubagentDone,
  setSubagentError,
  resetSubagentStatus,
  formatSubagentStatusLabel,
} from '../../../src/services/subagentStatus.js';

describe('subagentStatus', () => {
  beforeEach(() => {
    resetSubagentStatus();
  });

  it('starts idle', () => {
    expect(getSubagentStatus().phase).toBe('idle');
    expect(formatSubagentStatusLabel()).toBe('ready');
  });

  it('tracks running state with truncated task', () => {
    const longTask = 'x'.repeat(120);
    setSubagentRunning(longTask);
    const status = getSubagentStatus();
    expect(status.phase).toBe('running');
    expect(status.task).toHaveLength(80);
    expect(status.startedAt).toBeTruthy();
    expect(formatSubagentStatusLabel()).toContain('subagent:');
  });

  it('transitions to done and error', () => {
    setSubagentRunning('fix tests');
    setSubagentDone();
    expect(getSubagentStatus().phase).toBe('done');
    expect(getSubagentStatus().finishedAt).toBeTruthy();
    expect(formatSubagentStatusLabel()).toBe('subagent: finished');

    resetSubagentStatus();
    setSubagentRunning('fail task');
    setSubagentError();
    expect(getSubagentStatus().phase).toBe('error');
    expect(formatSubagentStatusLabel()).toBe('subagent: failed');
  });

  it('returns a copy so callers cannot mutate internal state', () => {
    setSubagentRunning('task');
    const snapshot = getSubagentStatus();
    snapshot.phase = 'idle';
    expect(getSubagentStatus().phase).toBe('running');
  });
});