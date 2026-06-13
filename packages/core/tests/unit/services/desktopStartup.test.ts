import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestDesktopStartup, withStartupDeadline } from '../../../../../apps/desktop/src/renderer/src/lib/startup.js';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('desktop startup UI boundary', () => {
  it('coalesces React StrictMode startup requests instead of starting two agents and MCP processes', async () => {
    const state = { sessionName: 'fixture' };
    const init = vi.fn(async () => state);
    vi.stubGlobal('window', { agentApi: { init } });
    const [first, second] = await Promise.all([requestDesktopStartup(), requestDesktopStartup()]);
    expect(init).toHaveBeenCalledOnce();
    expect(first).toBe(state); expect(second).toBe(state);
    await requestDesktopStartup();
    expect(init).toHaveBeenCalledTimes(2);
  });

  it('releases the startup screen with an actionable failure when IPC never replies', async () => {
    vi.useFakeTimers();
    const result = withStartupDeadline(new Promise(() => {}), 50).catch(error => error as Error);
    await vi.advanceTimersByTimeAsync(50);
    expect((await result).message).toContain('Check MCP connections in Settings');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the watchdog after success or an immediate initialization error', async () => {
    vi.useFakeTimers();
    expect(await withStartupDeadline(Promise.resolve('ready'))).toBe('ready');
    await expect(withStartupDeadline(Promise.reject(new Error('startup failed')))).rejects.toThrow('startup failed');
    expect(vi.getTimerCount()).toBe(0);
  });
});
