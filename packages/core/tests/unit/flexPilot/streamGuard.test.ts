import { describe, expect, it } from 'vitest';
import {
  MAX_PENDING_CHUNKS,
  STREAM_DIVERGED,
  StreamGuard,
  parseAll,
  type StreamChunk,
} from '../../../src/services/flexPilot/index.js';
import { unreliableChunks } from './fakes.js';

const PLAN = 'click 100 200\ntype "cats"\nclick 300 400\npress return\ndone "searched"\n';

function through(chunks: StreamChunk[]): { text: string; guard: StreamGuard } {
  const guard = new StreamGuard();
  return { text: chunks.map((c) => guard.feed(c)).join(''), guard };
}

const delta = (text: string, offset: number, attempt = 0) => ({ text, offset, attempt });

describe('StreamGuard', () => {
  it.each(Array.from({ length: 40 }, (_, seed) => seed))('delivers unreliable chunks once and in order (seed %i)', (seed) => {
    const chunks = unreliableChunks(PLAN, 4, seed);
    expect(chunks.map((c) => c.text).join('')).not.toBe(PLAN);
    const { text, guard } = through(chunks);
    expect(text).toBe(PLAN);
    expect(guard.missing).toBe(0);
    expect(guard.diverged).toBeNull();
    expect(guard.stats.repeats + guard.stats.reordered).toBeGreaterThan(0);
    // The commands parsed from the guarded text are the plan, each once.
    expect(parseAll(text).map((c) => c.raw)).toEqual(parseAll(PLAN).map((c) => c.raw));
  });

  it.each(Array.from({ length: 20 }, (_, seed) => seed))('passes only new text when a reply starts over (seed %i)', (seed) => {
    const { text, guard } = through(unreliableChunks(PLAN, 4, seed, 6));
    expect(text).toBe(PLAN);
    expect(guard.stats.restarts).toBe(1);
    expect(guard.diverged).toBeNull();
  });

  it('does not trust a restart with other lines', () => {
    const { text, guard } = through([delta('click 100 200\n', 0), delta('type ', 14), delta('click 999 999\n', 0, 1)]);
    expect(text).toBe('click 100 200\ntype ');
    expect(guard.diverged).toBe(STREAM_DIVERGED.restartedDifferently);
    expect(guard.feed(delta('more', 14, 1))).toBe('');
  });

  it('does not trust the same offset with other text', () => {
    const { text, guard } = through([delta('click 1 1\n', 0), delta('click 2 2\n', 0)]);
    expect(text).toBe('click 1 1\n');
    expect(guard.diverged).toBe(STREAM_DIVERGED.conflictingText);
  });

  it('does not trust a waiting chunk that disagrees with text that fills its gap', () => {
    const { text, guard } = through([delta('ab', 0), delta('XY', 3), delta('cde', 2)]);
    expect(text).toBe('ab');
    expect(guard.diverged).toBe(STREAM_DIVERGED.conflictingText);
  });

  it('holds back what follows a gap that never fills', () => {
    const { text, guard } = through([delta('click 1 1\n', 0), delta('click 3 3\n', 20)]);
    expect(text).toBe('click 1 1\n');
    expect(guard.missing).toBe(1);
  });

  it('drops late chunks from a replaced attempt', () => {
    const { text, guard } = through([delta('click 1 1\n', 0, 1), delta('click 1 1\n', 0, 0)]);
    expect(text).toBe('click 1 1\n');
    expect(guard.stats.repeats).toBe(1);
  });

  it('passes plain text through, including intended repeats', () => {
    const { text } = through(['scroll 1 1 0 300\n', 'scroll 1 1 0 300\n']);
    expect(text).toBe('scroll 1 1 0 300\nscroll 1 1 0 300\n');
  });

  it('bounds waiting chunks', () => {
    const guard = new StreamGuard();
    for (let i = 0; i <= MAX_PENDING_CHUNKS + 10; i++) guard.feed(delta('x', 10 + i));
    expect(guard.diverged).toBe(STREAM_DIVERGED.outOfOrder);
    expect(guard.missing).toBe(0);
  });

  it('refuses negative or fractional offsets', () => {
    expect(through([delta('x', -1)]).guard.diverged).toBe(STREAM_DIVERGED.negativeOffset);
    expect(through([delta('x', 0.5)]).guard.diverged).toBe(STREAM_DIVERGED.negativeOffset);
  });
});
