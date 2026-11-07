import { describe, expect, it } from 'vitest';
import { timelineTurns, turnEndId } from './timeline.js';
import type { ChatMessage } from './types.js';

const m = (id: string, role: ChatMessage['role'], content = id): ChatMessage => ({ id, role, content, timestamp: '2026-01-01T00:00:00Z' });
const chat = [m('u1', 'user', 'first   question'), m('a1', 'assistant'), m('t1', 'tool'), m('a2', 'assistant'), m('u2', 'user', 'x'.repeat(100)), m('a3', 'assistant')];

describe('timeline', () => {
  it('lists user turns with previews', () => {
    const turns = timelineTurns(chat);
    expect(turns.map((t) => t.position)).toEqual([1, 2]);
    expect(turns[0]!.preview).toBe('first question');
    expect(turns[1]!.preview.endsWith('…')).toBe(true);
  });
  it('ends a turn at its last assistant message', () => {
    expect(turnEndId(chat, 'u1')).toBe('a2');
    expect(turnEndId(chat, 'u2')).toBe('a3');
    expect(turnEndId([m('u9', 'user')], 'u9')).toBe('u9');
    expect(turnEndId(chat, 'missing')).toBe('missing');
  });
});
