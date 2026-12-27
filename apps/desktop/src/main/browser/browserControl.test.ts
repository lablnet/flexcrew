import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserControls } from './browserControl.js';

const CHAT = 'chat';
const setup = (timeoutMs?: number) => {
  const changes: string[] = [];
  const controls: BrowserControls = new BrowserControls((name) => changes.push(controls.owner(name)), timeoutMs);
  return { controls, changes };
};
const settled = async (promise: Promise<unknown>) => {
  let done = false;
  void promise.then(() => { done = true; }, () => { done = true; });
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  return done;
};

describe('BrowserControls', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps control with the agent between actions and frees it when the turn ends', async () => {
    const { controls, changes } = setup();
    controls.beginTurn(CHAT);
    expect(controls.owner(CHAT)).toBe('none');
    for (let i = 0; i < 3; i++) {
      expect(await controls.acquire(CHAT)).toBe(false);
      controls.actionDone(CHAT);
      expect(controls.owner(CHAT)).toBe('agent');
    }
    controls.endTurn(CHAT);
    // One change to the agent and one back: nothing flickers per action.
    expect(changes).toEqual(['agent', 'none']);
  });

  it('frees control after the last action of work outside a turn', async () => {
    const { controls } = setup();
    await controls.acquire(CHAT);
    await controls.acquire(CHAT);
    controls.actionDone(CHAT);
    expect(controls.owner(CHAT)).toBe('agent');
    controls.actionDone(CHAT);
    expect(controls.owner(CHAT)).toBe('none');
  });

  it('makes actions wait while the user has control, and says the page may have changed', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    await controls.acquire(CHAT);
    controls.actionDone(CHAT);
    expect(controls.take(CHAT)).toBe(true);
    const first = controls.acquire(CHAT);
    const second = controls.acquire(CHAT);
    expect(await settled(first)).toBe(false);
    expect(controls.giveBack(CHAT)).toBe(true);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(controls.owner(CHAT)).toBe('agent');
    expect(await controls.acquire(CHAT)).toBe(false);
  });

  it('reports a takeover the agent did not notice because it was not using the page', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    await controls.acquire(CHAT);
    controls.take(CHAT);
    controls.giveBack(CHAT);
    expect(await controls.acquire(CHAT)).toBe(true);
    expect(await controls.acquire(CHAT)).toBe(false);
  });

  it('only takes control from the agent and only gives back what the user has', () => {
    const { controls, changes } = setup();
    expect(controls.take(CHAT)).toBe(false);
    expect(controls.giveBack(CHAT)).toBe(false);
    expect(changes).toEqual([]);
  });

  it('Stop cancels a waiting action and the next turn starts clean', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    await controls.acquire(CHAT);
    controls.take(CHAT);
    const waiting = controls.acquire(CHAT);
    controls.endTurn(CHAT);
    await expect(waiting).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(controls.owner(CHAT)).toBe('none');
    controls.beginTurn(CHAT);
    expect(await controls.acquire(CHAT)).toBe(false);
  });

  it('an aborted request never takes control', async () => {
    const { controls } = setup();
    const abort = new AbortController();
    controls.beginTurn(CHAT);
    await controls.acquire(CHAT);
    controls.take(CHAT);
    const waiting = controls.acquire(CHAT, abort.signal);
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'CANCELLED' });
    await expect(controls.acquire('other', abort.signal)).rejects.toMatchObject({ code: 'CANCELLED' });
    expect([controls.owner(CHAT), controls.owner('other')]).toEqual(['user', 'none']);
  });

  it('stops waiting after the limit and leaves control with the user', async () => {
    vi.useFakeTimers();
    const { controls } = setup(1000);
    controls.beginTurn(CHAT);
    await controls.acquire(CHAT);
    controls.take(CHAT);
    const waiting = expect(controls.acquire(CHAT)).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
    expect(controls.owner(CHAT)).toBe('user');
  });

  it('keeps chats apart, also when one page is closed', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT); controls.beginTurn('other');
    await controls.acquire(CHAT); await controls.acquire('other');
    controls.forget(CHAT);
    expect([controls.owner(CHAT), controls.owner('other')]).toEqual(['none', 'agent']);
    // The same turn may open the page again and must still keep control between actions.
    await controls.acquire(CHAT); controls.actionDone(CHAT);
    expect(controls.owner(CHAT)).toBe('agent');
  });
});
