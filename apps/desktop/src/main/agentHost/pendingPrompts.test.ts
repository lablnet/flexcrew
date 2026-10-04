import { describe, expect, it } from 'vitest';
import { createPendingPrompts, type PromptOrigin } from './pendingPrompts.js';

function setup(origin: () => PromptOrigin = () => ({})) {
  const events: Array<{ channel: string; payload: unknown }> = [];
  let next = 0;
  const prompts = createPendingPrompts({ emit: (channel, payload) => events.push({ channel, payload }), newId: () => `id-${++next}`, origin });
  return { prompts, events };
}

describe('pending prompts', () => {
  it('holds an approval until it is taken, and hands it out once', async () => {
    const { prompts, events } = setup();
    const outcome = prompts.askApproval('shell', 'ls');
    expect(events).toEqual([{ channel: 'agent:approval-needed', payload: { id: 'id-1', type: 'shell', details: 'ls' } }]);
    expect(prompts.list()).toEqual([{ kind: 'approval', id: 'id-1', type: 'shell', details: 'ls' }]);
    const waiting = prompts.takeApproval('id-1');
    expect(prompts.takeApproval('id-1')).toBeUndefined();
    expect(prompts.list()).toEqual([]);
    waiting?.settle([true, 'approved', false]);
    await expect(outcome).resolves.toEqual([true, 'approved', false]);
  });

  it('answers questions once and ignores an unknown id', async () => {
    const { prompts } = setup();
    const answers = prompts.askQuestions([{ id: 'q', question: 'Which?', options: ['a', 'b'] }]);
    prompts.answerQuestions('nope', { q: 'b' });
    expect(prompts.list()).toHaveLength(1);
    prompts.answerQuestions('id-1', { q: 'a' });
    prompts.answerQuestions('id-1', { q: 'b' });
    await expect(answers).resolves.toEqual({ q: 'a' });
  });

  it('marks prompts raised by a Side Chat turn, also when they are shown again', () => {
    let origin: PromptOrigin = { sideChat: true, sideChatId: 'tab-1' };
    const { prompts, events } = setup(() => origin);
    void prompts.askApproval('shell', 'ls');
    origin = {};
    void prompts.askQuestions([{ id: 'q', question: 'Which?', options: ['a'] }]);
    expect(prompts.list()).toEqual([
      { kind: 'approval', id: 'id-1', type: 'shell', details: 'ls', sideChat: true, sideChatId: 'tab-1' },
      { kind: 'question', id: 'id-2', questions: [{ id: 'q', question: 'Which?', options: ['a'] }] },
    ]);
    events.length = 0;
    prompts.replay();
    expect(events).toEqual([
      { channel: 'agent:approval-needed', payload: { id: 'id-1', type: 'shell', details: 'ls', sideChat: true, sideChatId: 'tab-1' } },
      { channel: 'agent:qa-needed', payload: { id: 'id-2', questions: [{ id: 'q', question: 'Which?', options: ['a'] }] } },
    ]);
  });

  it('denies everything as interrupted when the turn stops', async () => {
    const { prompts } = setup();
    const approval = prompts.askApproval('shell', 'ls');
    const answers = prompts.askQuestions([{ id: 'q', question: 'Which?', options: ['a'] }]);
    prompts.cancelAll();
    await expect(approval).resolves.toEqual([false, 'interrupted', false]);
    await expect(answers).resolves.toEqual({});
    expect(prompts.list()).toEqual([]);
  });

  it('tells a watcher whether anything waits, until it stops watching', () => {
    const { prompts } = setup();
    const seen: boolean[] = [];
    const stop = prompts.watch(waiting => seen.push(waiting));
    void prompts.askApproval('shell', 'ls');
    prompts.takeApproval('id-1')?.settle([false, 'denied', false]);
    stop();
    void prompts.askApproval('shell', 'ls');
    expect(seen).toEqual([false, true, false]);
  });
});
