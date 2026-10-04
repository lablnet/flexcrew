import { describe, it, expect, beforeEach } from 'vitest';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';
import {
  registerSubagent,
  markSubagentDone,
  markSubagentError,
  clearAllSubagents,
  formatSubagentStatusLabel,
  getActiveSubagents,
  getAllSubagentEntries,
  getSubagentEntriesFor,
  clearFinishedSubagentsFor,
  markSubagentRunning,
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

  it('starts a waiting subagent only when it is marked running', () => {
    registerSubagent('w', 'review', 'audit', { label: '  Audit auth  ', waiting: true });
    expect(getAllSubagentEntries()[0]).toMatchObject({ phase: 'idle', label: 'Audit auth' });
    // Waiting still counts as active, so the status line does not say "ready".
    expect(getActiveSubagents()).toHaveLength(1);
    markSubagentRunning('w');
    expect(getAllSubagentEntries()[0].phase).toBe('running');
  });

  it('keeps each chat\'s subagents apart', () => {
    const chat = (sessionName: string) => ({ agent: { sessionName }, role: 'coding', agentMode: 'build' }) as any;
    withParentAgentContext(chat('code-1'), () => registerSubagent('a', 'review', 'one'));
    withParentAgentContext(chat('code-2'), () => registerSubagent('b', 'review', 'two'));
    expect(getSubagentEntriesFor('code-1').map((entry) => entry.id)).toEqual(['a']);
    expect(getSubagentEntriesFor('code-2').map((entry) => entry.id)).toEqual(['b']);

    markSubagentDone('a');
    markSubagentDone('b');
    clearFinishedSubagentsFor('code-1');
    expect(getAllSubagentEntries().map((entry) => entry.id)).toEqual(['b']);
  });

  it('a side chat\'s subagents belong to the chat it branched from', () => {
    const side = { agent: { sessionName: 'side-1', conversationBranch: { parentSessionName: 'code-1', subagents: new Map() } }, role: 'coding', agentMode: 'build' } as any;
    withParentAgentContext(side, () => registerSubagent('s', 'explore', 'look'));
    expect(side.agent.conversationBranch.subagents.get('s').owner).toBe('code-1');
  });

  it('drops the oldest finished entries so the list stays bounded', () => {
    for (let index = 0; index < 60; index++) {
      registerSubagent(`f-${index}`, 'explore', 'x');
      markSubagentDone(`f-${index}`);
    }
    registerSubagent('live', 'explore', 'x');
    const ids = getAllSubagentEntries().map((entry) => entry.id);
    expect(ids).toContain('live');
    expect(ids).toContain('f-59');
    expect(ids).not.toContain('f-0');
    expect(ids.length).toBeLessThanOrEqual(41);
  });
});
