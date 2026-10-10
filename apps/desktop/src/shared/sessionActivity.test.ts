import { describe, expect, it } from 'vitest';
import { buildSessionActivity, sessionIndicator, sessionIndicatorLabel, sessionIndicatorTitle, sessionRowStatus, waitKindLabel, waitingChats } from './sessionActivity.js';

const facts = () => ({
  open: 'code-open',
  running: ['code-open', 'code-a', 'code-b', 'code-a'],
  finished: ['code-done', 'code-open'],
  background: [
    { sessionName: 'code-a', interactions: [{ kind: 'approval' as const, details: '\n  Run: npm test  \nmore' }, { kind: 'question' as const, questions: [{ question: 'Approve this plan?' }] }] },
    { sessionName: 'code-b', interactions: [], budgetPause: 'This chat reached its limit of 1,000 tokens. It is paused before the next step.' },
    { sessionName: 'code-c', interactions: [] },
  ],
});

describe('session activity', () => {
  it('lists working and finished chats once each', () => {
    const activity = buildSessionActivity(facts());
    expect(activity.running).toEqual(['code-open', 'code-a', 'code-b']);
    // The open chat is never "finished while you were away".
    expect(activity.finished).toEqual(['code-done']);
  });

  it('puts every background approval, question and spending pause in the inbox', () => {
    const { waiting } = buildSessionActivity(facts());
    expect(waiting).toEqual([
      { sessionName: 'code-a', kind: 'approval', summary: 'Run: npm test' },
      { sessionName: 'code-a', kind: 'question', summary: 'Approve this plan?' },
      { sessionName: 'code-b', kind: 'limit', summary: 'This chat reached its limit of 1,000 tokens. It is paused before the next step.' },
    ]);
  });

  it('keeps the open chat out of the inbox and bounds long summaries', () => {
    const base = facts();
    const activity = buildSessionActivity({ ...base, background: [
      { sessionName: 'code-open', interactions: [{ kind: 'approval', details: 'x' }] },
      { sessionName: 'code-a', interactions: [{ kind: 'approval', details: 'y'.repeat(500) }, { kind: 'approval' }, { kind: 'question', questions: [] }] },
    ] });
    expect(activity.waiting.map(item => item.sessionName)).toEqual(['code-a', 'code-a', 'code-a']);
    expect(activity.waiting[0]!.summary).toHaveLength(140);
    expect(activity.waiting[1]!.summary).toBe('Needs your approval');
    expect(activity.waiting[2]!.summary).toBe('Has a question for you');
  });

  it('shows one indicator per chat, waiting before working before finished', () => {
    const activity = buildSessionActivity(facts());
    expect(sessionIndicator(activity, 'code-a')).toBe('waiting');
    expect(sessionIndicator(activity, 'code-b')).toBe('waiting');
    expect(sessionIndicator(activity, 'code-open')).toBe('running');
    expect(sessionIndicator(activity, 'code-done')).toBe('finished');
    expect(sessionIndicator(activity, 'code-idle')).toBeNull();
    expect(sessionIndicatorLabel('waiting')).toBe('Waiting for you');
    expect(sessionIndicatorLabel(null)).toBe('');
  });

  it('groups the inbox by chat', () => {
    const grouped = waitingChats(buildSessionActivity(facts()));
    expect(grouped.map(chat => [chat.sessionName, chat.items.length])).toEqual([['code-a', 2], ['code-b', 1]]);
    expect(['approval', 'question', 'limit'].map(kind => waitKindLabel(kind as never))).toEqual(['Approval', 'Question', 'Paused']);
  });
});

describe('usage on a row', () => {
  it('adds what a working or finished chat has used, and nothing for a chat that used nothing', () => {
    const activity = buildSessionActivity({ ...facts(), running: ['a', 'b'], finished: ['c'], usage: { a: { tokens: 12_300, usd: 0.04 }, b: { tokens: 0, usd: 0 }, z: { tokens: 5, usd: 0 } } });
    expect(Object.keys(activity.usage)).toEqual(['a']);
    expect(sessionIndicatorTitle(activity, 'a')).toMatch(/^Working · .*tokens/);
    expect(sessionIndicatorTitle(activity, 'b')).toBe('Working');
    expect(sessionIndicatorTitle(activity, 'nobody')).toBe('');
  });
});

describe('sessionRowStatus', () => {
  const activity = { running: ['code-a'], finished: ['code-b'], waiting: [], usage: { 'code-b': '1.2k tokens' } };
  it('gives a row its dot and a name for it, and nothing for an idle chat', () => {
    expect(sessionRowStatus(activity, 'code-a')).toEqual({ tone: 'running', label: 'Working' });
    expect(sessionRowStatus(activity, 'code-b')).toEqual({ tone: 'finished', label: 'Finished while you were away · 1.2k tokens' });
    expect(sessionRowStatus(activity, 'code-c')).toBeUndefined();
  });
});
