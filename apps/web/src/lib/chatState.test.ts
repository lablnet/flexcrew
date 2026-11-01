import { describe, expect, it } from 'vitest';
import { applyRunEvent, initialChatState, statusLine } from './chatState.js';
import type { ChatMessage, RunEvent } from './types.js';

const message = (id: string, role: ChatMessage['role'], content = ''): ChatMessage => ({ id, role, content, timestamp: '' });
const apply = (events: RunEvent[]) => events.reduce(applyRunEvent, initialChatState);

describe('applyRunEvent', () => {
  it('accumulates streamed text and clears it when the assistant message arrives', () => {
    const streaming = apply([{ id: 1, type: 'delta', data: { text: 'Hel' } }, { id: 2, type: 'delta', data: { text: 'lo' } }]);
    expect(streaming).toMatchObject({ streamText: 'Hello', processing: true, lastEventId: 2 });
    const done = applyRunEvent(streaming, { id: 3, type: 'message', data: message('a1', 'assistant', 'Hello') });
    expect(done.streamText).toBe('');
    expect(done.messages).toHaveLength(1);
  });

  it('keeps streamed text when a tool message arrives mid-run', () => {
    const state = apply([{ id: 1, type: 'delta', data: { text: 'x' } }, { id: 2, type: 'message', data: message('t1', 'tool', 'out') }]);
    expect(state.streamText).toBe('x');
  });

  it('ignores replayed duplicates of messages already shown', () => {
    const seeded = { ...initialChatState, messages: [message('a1', 'assistant', 'Hello')] };
    const replayed = applyRunEvent(seeded, { id: 1, type: 'message', data: message('a1', 'assistant', 'Hello') });
    expect(replayed.messages).toHaveLength(1);
  });

  it('records errors and stops processing', () => {
    const state = apply([{ id: 1, type: 'delta', data: { text: 'x' } }, { id: 2, type: 'error', data: { message: 'boom' } }]);
    expect(state).toMatchObject({ processing: false, error: 'boom', streamText: '' });
  });

  it('never moves the last event id backwards', () => {
    expect(apply([{ id: 5, type: 'title', data: { title: 't' } }, { id: 2, type: 'title', data: { title: 'u' } }]).lastEventId).toBe(5);
  });
});

describe('statusLine', () => {
  it('shows the current tool while working and nothing otherwise', () => {
    expect(statusLine([message('1', 'activity', 'Read a.txt')], true)).toBe('Read a.txt');
    expect(statusLine([message('1', 'user', 'hi')], true)).toBe('Thinking…');
    expect(statusLine([], false)).toBe('');
  });
});

describe('interaction events', () => {
  it('shows a pending approval until it is resolved or the run ends', () => {
    const card = { id: 'i1', kind: 'approval' as const, title: 'Write a.txt', details: 'x' };
    const waiting = applyRunEvent(initialChatState, { id: 1, type: 'interaction', data: card });
    expect(waiting.interactions).toEqual([card]);
    expect(applyRunEvent(waiting, { id: 2, type: 'interaction', data: { ...card, resolved: true } }).interactions).toEqual([]);
    expect(applyRunEvent(waiting, { id: 2, type: 'done', data: { status: 'cancelled' } }).interactions).toEqual([]);
  });
});
