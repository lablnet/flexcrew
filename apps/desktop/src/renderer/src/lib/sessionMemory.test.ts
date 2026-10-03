import { describe, expect, it } from 'vitest';
import { createSessionMemory, forgetSessionMemory } from './sessionMemory.js';

describe('session memory', () => {
  it('keeps the same key apart in two chats', () => {
    const memory = createSessionMemory<boolean>();
    memory.set('code-1', 'Done.', true);
    expect(memory.get('code-1', 'Done.')).toBe(true);
    expect(memory.get('code-2', 'Done.')).toBeUndefined();
  });

  it('forgets a deleted chat in every memory and leaves the others', () => {
    const sent = createSessionMemory<boolean>();
    const cards = createSessionMemory<string>();
    sent.set('code-1', 'a', true);
    cards.set('code-1', 'b', 'dismissed');
    cards.set('code-2', 'b', 'started');
    forgetSessionMemory('code-1');
    expect(sent.get('code-1', 'a')).toBeUndefined();
    expect(cards.get('code-1', 'b')).toBeUndefined();
    expect(cards.get('code-2', 'b')).toBe('started');
  });
});
