import { beforeEach, describe, expect, it } from 'vitest';
import {
  SUBAGENT_ACTIVITY_LIMITS,
  appendSubagentText,
  clearSubagentActivity,
  getSubagentActivity,
  recordSubagentReport,
  recordSubagentStep,
} from '../../../src/services/agent/subagentActivity.js';
import { clearAllSubagents, getSubagentDetailFor, registerSubagent } from '../../../src/services/agent/subagentRegistry.js';
import { withParentAgentContext } from '../../../src/agent/parentContext.js';

const at = () => new Date('2026-01-01T10:00:00Z');

beforeEach(() => {
  clearSubagentActivity();
  clearAllSubagents();
});

describe('subagent activity', () => {
  it('is empty for an unknown subagent', () => {
    expect(getSubagentActivity('nobody')).toEqual({ steps: [], droppedSteps: 0, text: '' });
  });

  it('keeps steps in order and starts the live text again at each step', () => {
    appendSubagentText('a', 'Let me look');
    recordSubagentStep('a', 'Read · api.ts', at);
    expect(getSubagentActivity('a')).toEqual({ steps: [{ label: 'Read · api.ts', at: '2026-01-01T10:00:00.000Z' }], droppedSteps: 0, text: '' });
    appendSubagentText('a', 'Found ');
    appendSubagentText('a', 'routes');
    expect(getSubagentActivity('a').text).toBe('Found routes');
  });

  it('keeps the report and clears the live text when the subagent finishes', () => {
    appendSubagentText('a', 'writing');
    recordSubagentReport('a', 'Final report');
    expect(getSubagentActivity('a')).toMatchObject({ text: '', report: 'Final report' });
  });

  it('bounds steps, labels, live text, the report and how many subagents are remembered', () => {
    for (let index = 0; index < SUBAGENT_ACTIVITY_LIMITS.steps + 5; index++) recordSubagentStep('a', `step ${index}`, at);
    const activity = getSubagentActivity('a');
    expect(activity.steps).toHaveLength(SUBAGENT_ACTIVITY_LIMITS.steps);
    expect(activity.droppedSteps).toBe(5);
    expect(activity.steps[0].label).toBe('step 5');

    recordSubagentStep('b', 'x'.repeat(1000), at);
    expect(getSubagentActivity('b').steps[0].label).toHaveLength(SUBAGENT_ACTIVITY_LIMITS.stepLabel);

    appendSubagentText('b', 'y'.repeat(SUBAGENT_ACTIVITY_LIMITS.text) + 'END');
    expect(getSubagentActivity('b').text).toHaveLength(SUBAGENT_ACTIVITY_LIMITS.text);
    expect(getSubagentActivity('b').text.endsWith('END')).toBe(true);

    recordSubagentReport('b', 'z'.repeat(SUBAGENT_ACTIVITY_LIMITS.report + 10));
    expect(getSubagentActivity('b').report).toHaveLength(SUBAGENT_ACTIVITY_LIMITS.report);

    for (let index = 0; index < SUBAGENT_ACTIVITY_LIMITS.records + 1; index++) recordSubagentStep(`many-${index}`, 'x', at);
    expect(getSubagentActivity('a').steps).toEqual([]);
    expect(getSubagentActivity(`many-${SUBAGENT_ACTIVITY_LIMITS.records}`).steps).toHaveLength(1);
  });

  it('returns copies, so a reader cannot change what is kept', () => {
    recordSubagentStep('a', 'Read', at);
    getSubagentActivity('a').steps[0].label = 'changed';
    expect(getSubagentActivity('a').steps[0].label).toBe('Read');
  });
});

describe('getSubagentDetailFor', () => {
  const chat = (sessionName: string) => ({ agent: { sessionName }, role: 'coding', agentMode: 'build' }) as any;

  it('gives a chat its own subagent with its activity', () => {
    withParentAgentContext(chat('code-1'), () => registerSubagent('sub-1', 'explore', 'find routes', { label: 'Routes' }));
    recordSubagentStep('sub-1', 'Search · routes', at);
    const detail = getSubagentDetailFor('code-1', 'sub-1');
    expect(detail?.entry).toMatchObject({ id: 'sub-1', label: 'Routes', owner: 'code-1' });
    expect(detail?.steps).toHaveLength(1);
  });

  it('answers another chat exactly as it answers a missing id', () => {
    withParentAgentContext(chat('code-1'), () => registerSubagent('sub-1', 'explore', 'find routes'));
    expect(getSubagentDetailFor('code-2', 'sub-1')).toBeNull();
    expect(getSubagentDetailFor('code-1', 'missing')).toBeNull();
  });
});
