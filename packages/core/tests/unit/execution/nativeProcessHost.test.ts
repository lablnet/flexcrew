import { EventEmitter } from 'node:events';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nodeNativeProcessHost } from '../../../src/execution/hypermachine/NativeProcessHost.js';

afterEach(() => vi.useRealTimers());
describe('bounded native process shutdown', () => {
  it('escalates a stuck child, removes timeout listeners, and permits a fresh cleanup retry', async () => {
    vi.useFakeTimers();
    const child = Object.assign(new EventEmitter(), { pid: 123, exitCode: null, signalCode: null, kill: vi.fn(() => true) });
    const process = child as unknown as ChildProcessWithoutNullStreams;
    const first = expect(nodeNativeProcessHost.stop(process)).rejects.toThrow('did not stop');
    await vi.advanceTimersByTimeAsync(3000);
    expect(child.kill).toHaveBeenCalledWith('SIGKILL');
    await vi.advanceTimersByTimeAsync(3000); await first;
    expect(child.listenerCount('exit')).toBe(0);
    const retry = nodeNativeProcessHost.stop(process);
    child.emit('exit', 0, null); await retry;
    expect(child.listenerCount('exit')).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
