import { describe, expect, it } from 'vitest';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { linkSubagentCards, pickSubagent, subagentPaneView, subagentRow } from './subagents.js';

function entry(patch: Partial<SubagentEntry>): SubagentEntry {
  return { id: 'a', role: 'review', task: 'Review the backend folder for gaps', phase: 'running', startedAt: '2026-01-01T00:00:00Z', ...patch };
}

describe('subagentRow', () => {
  it('shows the label as the title, keeps the brief as detail and names what it is doing', () => {
    const row = subagentRow(entry({ label: 'Review backend', currentTool: 'Read · api.ts' }));
    expect(row).toMatchObject({ title: 'Review backend', detail: 'Review the backend folder for gaps', status: 'running', statusText: 'Read · api.ts', role: 'review', tone: 'review' });
  });

  it('falls back to the brief, a thinking status and the role name', () => {
    expect(subagentRow(entry({ role: 'email' }))).toMatchObject({ title: 'Review the backend folder for gaps', statusText: 'Thinking…', role: 'email', tone: 'default' });
  });

  it('offers Stop only for a background specialist that has not ended', () => {
    expect(subagentRow(entry({ background: true, currentTool: 'Read · a.ts' }))).toMatchObject({ canStop: true, statusText: 'In the background · Read · a.ts' });
    expect(subagentRow(entry({ background: true, phase: 'idle' })).canStop).toBe(true);
    expect(subagentRow(entry({ background: true, phase: 'done' })).canStop).toBe(false);
    expect(subagentRow(entry({})).canStop).toBe(false);
  });

  it('describes waiting, finished and failed specialists', () => {
    expect(subagentRow(entry({ phase: 'idle' }))).toMatchObject({ status: 'waiting', statusText: 'Waiting for a free slot' });
    expect(subagentRow(entry({ phase: 'done', toolCount: 7 })).statusText).toBe('Done · 7 steps');
    expect(subagentRow(entry({ phase: 'done', toolCount: 1 })).statusText).toBe('Done · 1 step');
    expect(subagentRow(entry({ phase: 'done' })).statusText).toBe('Done');
    expect(subagentRow(entry({ phase: 'error' }))).toMatchObject({ status: 'failed', statusText: 'Stopped or failed' });
  });
});

describe('linkSubagentCards', () => {
  const at = '2026-01-01T00:00:00Z';
  const message = (id: string, role: ChatMessage['role'], content: string): ChatMessage => ({ id, role, content, kind: 'text', timestamp: at });
  const linked = (messages: ChatMessage[], subagents: SubagentEntry[]) =>
    [...linkSubagentCards(messages, subagents)].map(([card, linkedEntry]) => [card, linkedEntry.id]);

  it('links the card of a follow-up to the specialist it messaged', () => {
    const messages = [message('u', 'user', 'more'), message('a1', 'activity', 'Message subagent')];
    expect(linked(messages, [entry({ id: 'sub-1', label: 'Backend' })])).toEqual([['a1', 'sub-1']]);
  });

  it('links each card to the specialist with its name, whatever order they registered in', () => {
    const messages = [message('u', 'user', 'review'), message('a1', 'activity', 'Spawn subagent · Backend'), message('a2', 'activity', 'Spawn subagent · Web')];
    const subagents = [entry({ id: 'sub-2', label: 'Web' }), entry({ id: 'sub-1', label: 'Backend' })];
    expect(linked(messages, subagents)).toEqual([['a1', 'sub-1'], ['a2', 'sub-2']]);
  });

  it('falls back to call order for cards without a name', () => {
    const messages = [message('a1', 'activity', 'Spawn subagent'), message('a2', 'activity', 'Spawn subagent')];
    expect(linked(messages, [entry({ id: 'sub-1' }), entry({ id: 'sub-2' })])).toEqual([['a1', 'sub-1'], ['a2', 'sub-2']]);
  });

  it('matches a long name by the part the card shows', () => {
    const label = 'Review the whole backend service including auth';
    const messages = [message('a1', 'activity', `Spawn subagent · ${label.slice(0, 40)}`)];
    expect(linked(messages, [entry({ id: 'sub-9', label })])).toEqual([['a1', 'sub-9']]);
  });

  it('links only the current turn and only spawn calls', () => {
    const messages = [
      message('old', 'activity', 'Spawn subagent · Earlier'),
      message('u', 'user', 'again'),
      message('r', 'activity', 'Read · a.ts'),
      message('a1', 'activity', 'Spawn subagent · Now'),
    ];
    expect(linked(messages, [entry({ id: 'sub-1', label: 'Now' })])).toEqual([['a1', 'sub-1']]);
  });

  it('leaves a card unlinked when there is no specialist for it, and ignores other handoffs', () => {
    const messages = [message('a1', 'activity', 'Spawn subagent'), message('a2', 'activity', 'Spawn subagent')];
    expect(linked(messages, [entry({ id: 'cowork-123' }), entry({ id: 'sub-1' })])).toEqual([['a1', 'sub-1']]);
  });
});

describe('subagentPaneView', () => {
  const detailOf = (id: string, patch = {}) => ({ entry: entry({ id }), steps: [], droppedSteps: 0, text: '', ...patch });

  it('shows the chosen specialist, else a working one, else the newest', () => {
    const all = [entry({ id: 'a', phase: 'done' }), entry({ id: 'b', phase: 'running' }), entry({ id: 'c', phase: 'done' })];
    expect(pickSubagent(all, 'c')?.id).toBe('c');
    expect(pickSubagent(all, undefined)?.id).toBe('b');
    expect(pickSubagent(all, 'gone')?.id).toBe('b');
    expect(pickSubagent([all[0], all[2]], undefined)?.id).toBe('c');
    expect(pickSubagent([], 'a')).toBeNull();
  });

  it('says so when the chat has no specialists', () => {
    const view = subagentPaneView([], undefined, null);
    expect(view.selected).toBeNull();
    expect(view.subtitle).toBe('None in this turn');
  });

  it('shows steps, live text and follows a working specialist', () => {
    const view = subagentPaneView(
      [entry({ id: 'a', task: 'Find the routes' }), entry({ id: 'b', phase: 'done' })],
      'a',
      detailOf('a', { steps: [{ label: 'Read · api.ts', at: '2026-01-01T10:00:00Z' }], droppedSteps: 2, text: 'Looking at' }),
    );
    expect(view.subtitle).toBe('1 working · 2 in this turn');
    expect(view.brief).toBe('Find the routes');
    expect(view.steps.map((step) => step.label)).toEqual(['Read · api.ts']);
    expect(view.earlierSteps).toBe('2 earlier steps are no longer shown.');
    expect(view.liveText).toBe('Looking at');
    expect(view.report).toBeNull();
    expect(view.following).toBe(true);
  });

  it('shows the report of a finished specialist and stops following', () => {
    const view = subagentPaneView([entry({ id: 'a', phase: 'done' })], undefined, detailOf('a', { report: 'All good.' }));
    expect(view.report).toBe('All good.');
    expect(view.following).toBe(false);
    expect(view.subtitle).toBe('1 finished');
  });

  it('never shows another specialist\'s activity while the right one is still loading', () => {
    const view = subagentPaneView([entry({ id: 'a' }), entry({ id: 'b' })], 'b', detailOf('a', { text: 'from a', report: 'report a' }));
    expect(view.liveText).toBe('');
    expect(view.report).toBeNull();
    expect(view.steps).toEqual([]);
  });
});

