import { describe, expect, it } from 'vitest';
import type { ChatMessage } from '../../shared/types.js';
import { createLiveTurn } from './liveTurn.js';

const item = (id: string): ChatMessage => ({ id, role: 'activity', content: `step ${id}`, kind: 'text', timestamp: '2026-01-01T00:00:00.000Z' });

describe('the live items of a running turn', () => {
  it('gives them back in order, with the text being written', () => {
    const turn = createLiveTurn();
    turn.append(item('a'));
    turn.append(item('b'));
    turn.stream('agent:stream-token', { full: 'Writing the ans' });
    expect(turn.snapshot()).toEqual({ items: [item('a'), item('b')], streaming: 'Writing the ans' });
  });

  it('has no text between replies', () => {
    const turn = createLiveTurn();
    turn.stream('agent:stream-token', { full: 'partial' });
    turn.stream('agent:stream-end', { text: '' });
    turn.append(item('a'));
    expect(turn.snapshot().streaming).toBe('');
  });

  it('is empty after a reset, and keeps only the most recent items of a very long turn', () => {
    const turn = createLiveTurn(3);
    for (const id of ['a', 'b', 'c', 'd']) turn.append(item(id));
    expect(turn.snapshot().items.map(entry => entry.id)).toEqual(['b', 'c', 'd']);
    turn.stream('agent:stream-token', { full: 'x' });
    turn.reset();
    expect(turn.size).toBe(0);
    expect(turn.snapshot()).toEqual({ items: [], streaming: '' });
  });

  it('hands out a copy, so a later item does not change what was already given', () => {
    const turn = createLiveTurn();
    turn.append(item('a'));
    const given = turn.snapshot().items;
    turn.append(item('b'));
    expect(given).toHaveLength(1);
  });
});
