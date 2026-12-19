import { describe, expect, it } from 'vitest';
import { abortableDelay } from '../../../src/utils/async/abortableDelay.js';

describe('abortableDelay', () => {
  it('waits about the time asked', async () => {
    const started = performance.now();
    await abortableDelay(30, new AbortController().signal);
    expect(performance.now() - started).toBeGreaterThanOrEqual(25);
  });

  it('ends at once when stopped, before or during the wait, and never rejects', async () => {
    const stopped = new AbortController();
    stopped.abort();
    const started = performance.now();
    await abortableDelay(10_000, stopped.signal);
    const during = new AbortController();
    const waiting = abortableDelay(10_000, during.signal);
    during.abort();
    await waiting;
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
