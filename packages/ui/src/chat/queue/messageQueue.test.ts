import { describe, expect, it } from 'vitest';
import {
  EMPTY_QUEUE,
  MAX_QUEUED_PER_CHAT,
  canSteer,
  clearChat,
  clearSteering,
  enqueue,
  isAddToTurnKey,
  isSendNowKey,
  moveUp,
  nextFor,
  pause,
  promote,
  queuedFor,
  rejectionFor,
  rekeyChat,
  remove,
  restore,
  resume,
  setSteering,
  type MessageQueueState,
  type QueuedMessage,
} from './messageQueue.js';

function message(id: string, chatId = 'chat-a', extra: Partial<QueuedMessage> = {}): QueuedMessage {
  return { id, chatId, text: `text ${id}`, attachments: [], ...extra };
}

function queue(...messages: QueuedMessage[]): MessageQueueState {
  return messages.reduce<MessageQueueState>(enqueue, EMPTY_QUEUE);
}

const ids = (state: MessageQueueState, chatId = 'chat-a') => queuedFor(state, chatId).map(item => item.id);

describe('message queue', () => {
  it('sends messages of one chat in the order they were written', () => {
    const state = queue(message('1'), message('2'), message('3'));
    expect(ids(state)).toEqual(['1', '2', '3']);
    expect(nextFor(state, 'chat-a')?.id).toBe('1');
  });

  it('keeps each chat’s messages apart', () => {
    const state = queue(message('a1'), message('b1', 'chat-b'), message('a2'));
    expect(ids(state)).toEqual(['a1', 'a2']);
    expect(ids(state, 'chat-b')).toEqual(['b1']);
    expect(nextFor(state, 'chat-b')?.id).toBe('b1');
    expect(nextFor(state, 'chat-c')).toBe(null);
  });

  it('puts an urgent message ahead of its own chat only', () => {
    const state = enqueue(queue(message('b1', 'chat-b'), message('a1'), message('a2')), message('now', 'chat-a', { urgent: true }));
    expect(ids(state)).toEqual(['now', 'a1', 'a2']);
    expect(ids(state, 'chat-b')).toEqual(['b1']);
  });

  it('promotes a waiting message to the front and marks it urgent', () => {
    const state = promote(queue(message('1'), message('2'), message('3')), '3');
    expect(ids(state)).toEqual(['3', '1', '2']);
    expect(nextFor(state, 'chat-a')?.urgent).toBe(true);
    expect(promote(state, 'missing')).toBe(state);
  });

  it('moves a message up past the previous message of the same chat', () => {
    const state = queue(message('a1'), message('b1', 'chat-b'), message('a2'));
    expect(ids(moveUp(state, 'a2'))).toEqual(['a2', 'a1']);
    expect(ids(moveUp(state, 'a2'), 'chat-b')).toEqual(['b1']);
    expect(moveUp(state, 'a1')).toBe(state);
  });

  it('holds a paused queue but still releases urgent messages', () => {
    const paused = pause(queue(message('1'), message('2')), 'chat-a');
    expect(nextFor(paused, 'chat-a')).toBe(null);
    expect(nextFor(promote(paused, '2'), 'chat-a')?.id).toBe('2');
    expect(nextFor(resume(paused, 'chat-a'), 'chat-a')?.id).toBe('1');
  });

  it('restores a message that could not be sent to the front, without duplicates', () => {
    const state = queue(message('1'), message('2'));
    const taken = remove(state, '1');
    expect(ids(restore(taken, message('1')))).toEqual(['1', '2']);
    expect(ids(restore(state, message('1')))).toEqual(['1', '2']);
  });

  it('clears one chat and its pause without touching others', () => {
    const state = pause(queue(message('a1'), message('b1', 'chat-b')), 'chat-a');
    const cleared = clearChat(state, 'chat-a');
    expect(ids(cleared)).toEqual([]);
    expect(cleared.paused).toEqual([]);
    expect(ids(cleared, 'chat-b')).toEqual(['b1']);
  });

  it('moves a new chat’s messages and pause to its real id', () => {
    const state = pause(queue(message('n1', 'new'), message('a1'), message('n2', 'new')), 'new');
    const moved = rekeyChat(state, 'new', 'chat-9');
    expect(ids(moved, 'chat-9')).toEqual(['n1', 'n2']);
    expect(ids(moved, 'new')).toEqual([]);
    expect(moved.paused).toEqual(['chat-9']);
    expect(ids(moved)).toEqual(['a1']);
  });

  it('never mutates the previous state', () => {
    const state = queue(message('1'), message('2'));
    const snapshot = JSON.stringify(state);
    promote(state, '2'); moveUp(state, '2'); remove(state, '1'); pause(state, 'chat-a'); clearChat(state, 'chat-a');
    expect(JSON.stringify(state)).toBe(snapshot);
  });
});

describe('message queue admission', () => {
  const submission = { chatId: 'chat-a', text: 'hello', attachmentCount: 0, mustWait: true };

  it('rejects empty messages but accepts attachments alone', () => {
    expect(rejectionFor(EMPTY_QUEUE, { ...submission, text: '  ' })).toBe('empty');
    expect(rejectionFor(EMPTY_QUEUE, { ...submission, text: '', attachmentCount: 1 })).toBe(null);
  });

  it('caps the waiting messages per chat', () => {
    const full = queue(...Array.from({ length: MAX_QUEUED_PER_CHAT }, (_, index) => message(String(index))));
    expect(rejectionFor(full, submission)).toBe('full');
    expect(rejectionFor(full, { ...submission, chatId: 'chat-b' })).toBe(null);
  });

  it('refuses to make a command wait, but lets it run straight away', () => {
    expect(rejectionFor(EMPTY_QUEUE, { ...submission, text: '/clear', isCommand: true })).toBe('command');
    expect(rejectionFor(EMPTY_QUEUE, { ...submission, text: '/clear', isCommand: true, mustWait: false })).toBe(null);
    expect(rejectionFor(EMPTY_QUEUE, { ...submission, text: '/clear' })).toBe(null);
  });

  it('treats ⌘Enter and Ctrl+Enter as send now', () => {
    const key = { key: 'Enter', metaKey: false, ctrlKey: false, shiftKey: false };
    expect(isSendNowKey(key)).toBe(false);
    expect(isSendNowKey({ ...key, metaKey: true })).toBe(true);
    expect(isSendNowKey({ ...key, ctrlKey: true })).toBe(true);
    expect(isSendNowKey({ ...key, ctrlKey: true, shiftKey: true })).toBe(false);
    expect(isSendNowKey({ ...key, key: 'a', metaKey: true })).toBe(false);
  });
});

describe('adding a waiting message to the running turn', () => {
  it('allows text and files, never a command, an empty message or one already handed over', () => {
    expect(canSteer(message('a'), false)).toBe(true);
    expect(canSteer(message('a'), true)).toBe(false);
    expect(canSteer(message('a', 'chat-a', { attachments: ['file'] }), false)).toBe(true);
    expect(canSteer(message('a', 'chat-a', { text: '', attachments: ['file'] }), false)).toBe(true);
    expect(canSteer(message('a', 'chat-a', { text: '', attachments: ['file'] }), true)).toBe(false);
    expect(canSteer(message('a', 'chat-a', { text: '   ' }), false)).toBe(false);
    expect(canSteer(message('a', 'chat-a', { steering: true }), false)).toBe(false);
  });

  it('marks one message and keeps its place in the queue', () => {
    const state = setSteering(queue(message('a'), message('b')), 'b', true);
    expect(queuedFor(state, 'chat-a').map(item => [item.id, !!item.steering])).toEqual([['a', false], ['b', true]]);
    // Taking the mark off again, and marking an unknown message, change nothing else.
    expect(queuedFor(setSteering(state, 'b', false), 'chat-a').some(item => item.steering)).toBe(false);
    expect(setSteering(state, 'missing', true)).toBe(state);
  });

  it('makes what the turn did not take an ordinary waiting message again, for that chat only', () => {
    let state = queue(message('a'), message('b', 'chat-b'));
    state = setSteering(setSteering(state, 'a', true), 'b', true);
    state = clearSteering(state, 'chat-a');
    expect(queuedFor(state, 'chat-a')[0].steering).toBeUndefined();
    expect(queuedFor(state, 'chat-b')[0].steering).toBe(true);
    // Still first in line: it goes out the normal way.
    expect(nextFor(state, 'chat-a')?.id).toBe('a');
  });
});

describe('composer shortcuts', () => {
  const key = (extra: Partial<{ key: string; altKey: boolean; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean }> = {}) => ({ key: 'Enter', altKey: false, metaKey: false, ctrlKey: false, shiftKey: false, ...extra });
  it('reads Alt+Enter as "add to this turn" and nothing else as that', () => {
    expect(isAddToTurnKey(key({ altKey: true }))).toBe(true);
    expect(isAddToTurnKey(key())).toBe(false);
    expect(isAddToTurnKey(key({ altKey: true, shiftKey: true }))).toBe(false);
    expect(isAddToTurnKey(key({ altKey: true, metaKey: true }))).toBe(false);
    expect(isAddToTurnKey(key({ altKey: true, key: 'a' }))).toBe(false);
    // "Send now" keeps its own key.
    expect(isSendNowKey(key({ altKey: true }))).toBe(false);
  });
});
