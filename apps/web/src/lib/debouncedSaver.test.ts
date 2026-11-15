import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncedSaver } from './debouncedSaver.js';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createDebouncedSaver', () => {
  it('saves only the last value after the delay', async () => {
    const save = vi.fn(async () => {});
    const s = createDebouncedSaver<number>({ save, delayMs: 450 });
    s.schedule(1); s.schedule(2);
    await vi.advanceTimersByTimeAsync(449);
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(2);
  });
  it('flushes the pending value on dispose', async () => {
    const save = vi.fn(async () => {});
    const s = createDebouncedSaver<string>({ save, delayMs: 450 });
    s.schedule('last');
    await s.dispose();
    expect(save).toHaveBeenCalledWith('last');
    s.schedule('ignored');
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
  });
  it('waits for a create in flight before the next save', async () => {
    let id: string | null = null;
    let release!: () => void;
    const calls: string[] = [];
    const save = async (v: number) => {
      if (id === null) {
        calls.push(`create:${v}`);
        await new Promise<void>((r) => { release = r; });
        id = 'd1';
      } else calls.push(`update:${id}:${v}`);
    };
    const s = createDebouncedSaver<number>({ save, delayMs: 10 });
    s.schedule(1);
    await vi.advanceTimersByTimeAsync(10);
    s.schedule(2);
    await vi.advanceTimersByTimeAsync(10);
    expect(calls).toEqual(['create:1']);
    release();
    await s.flush();
    expect(calls).toEqual(['create:1', 'update:d1:2']);
  });
  it('flushes the previous value when the key changes and reports errors', async () => {
    const save = vi.fn(async (v: string) => { if (v === 'bad') throw new Error('x'); });
    const onError = vi.fn();
    const s = createDebouncedSaver<string>({ save, onError, delayMs: 450 });
    s.schedule('bad', 'a');
    s.schedule('b-val', 'b');
    await s.flush();
    expect(save.mock.calls.map((c) => c[0])).toEqual(['bad', 'b-val']);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
