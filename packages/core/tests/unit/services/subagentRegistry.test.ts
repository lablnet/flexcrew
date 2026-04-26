import { describe, it, expect, beforeEach } from 'vitest';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  clearAllSubagents,
  formatSubagentStatusLabel,
  getActiveSubagents,
  getAllSubagentEntries,
} from '../../../src/services/agent/subagentRegistry.js';

describe('subagentRegistry', () => {
  beforeEach(() => {
    clearAllSubagents();
  });

  it('starts with no active subagents', () => {
    expect(getActiveSubagents()).toHaveLength(0);
    expect(formatSubagentStatusLabel()).toBe('ready');
  });

  it('tracks running state with truncated task', () => {
    const id = 'test-1';
    const longTask = 'x'.repeat(200);
    registerSubagent(id, 'coding', longTask);
    const entry = getAllSubagentEntries().find((e) => e.id === id);
    expect(entry?.phase).toBe('running');
    expect(entry?.task).toHaveLength(120);
    expect(entry?.startedAt).toBeTruthy();
    expect(formatSubagentStatusLabel()).toContain('subagent:');
  });

  it('transitions to done and error', () => {
    const id1 = 'test-done';
    registerSubagent(id1, 'coding', 'fix tests');
    markSubagentDone(id1);
    expect(getAllSubagentEntries().find((e) => e.id === id1)?.phase).toBe('done');
    expect(formatSubagentStatusLabel()).toBe('subagent: finished');

    clearAllSubagents();
    const id2 = 'test-error';
    registerSubagent(id2, 'coding', 'fail task');
    markSubagentError(id2);
    expect(getAllSubagentEntries().find((e) => e.id === id2)?.phase).toBe('error');
    expect(formatSubagentStatusLabel()).toBe('subagent: failed');
  });

  it('lists multiple active subagents', () => {
    registerSubagent('a', 'coding', 'task a');
    registerSubagent('b', 'cowork', 'task b');
    expect(getActiveSubagents()).toHaveLength(2);
    expect(formatSubagentStatusLabel()).toBe('subagents: 2 active');
  });
});