import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserControls, ControlTakenError } from './browserControl.js';

const CHAT = 'chat';
const setup = (timeoutMs?: number) => {
  const changes: string[] = [];
  const controls: BrowserControls = new BrowserControls((name) => changes.push(controls.owner(name)), timeoutMs);
  return { controls, changes };
};
/** One agent action; resolves to whether the user had control since the agent last saw the page. */
const act = (controls: BrowserControls, name = CHAT, signal?: AbortSignal) => controls.run(name, signal, async () => controls.changedByUser(name));
/** An action that keeps running until `finish` is called. */
const longAction = (controls: BrowserControls, name = CHAT) => {
  let finish = () => {};
  const done = controls.run(name, undefined, () => new Promise<void>((resolve) => { finish = resolve; }));
  return { done, finish: () => { finish(); return done; } };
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
      expect(await act(controls)).toBe(false);
      expect(controls.owner(CHAT)).toBe('agent');
    }
    controls.endTurn(CHAT);
    // One change to the agent and one back: nothing flickers per action.
    expect(changes).toEqual(['agent', 'none']);
  });

  it('frees control after the last action of work outside a turn', async () => {
    const { controls } = setup();
    const first = longAction(controls);
    const second = longAction(controls);
    await settled(second.done);
    await first.finish();
    expect(controls.owner(CHAT)).toBe('agent');
    await second.finish();
    expect(controls.owner(CHAT)).toBe('none');
  });

  it('does not leave the page with the user when the work they took it from has ended', async () => {
    const { controls } = setup();
    const template = longAction(controls);
    await settled(template.done);
    expect(controls.take(CHAT)).toBe(true);
    expect(controls.owner(CHAT)).toBe('user');
    await template.finish();
    expect(controls.owner(CHAT)).toBe('none');
    // The agent's next turn is not made to wait for someone who is not holding anything.
    controls.beginTurn(CHAT);
    expect(await act(controls)).toBe(false);
  });

  it('makes actions wait while the user has control, and says the page may have changed', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    await act(controls);
    expect(controls.take(CHAT)).toBe(true);
    const first = act(controls);
    const second = act(controls);
    expect(await settled(first)).toBe(false);
    expect(controls.giveBack(CHAT)).toBe(true);
    expect([await first, await second]).toEqual([true, true]);
    expect(controls.owner(CHAT)).toBe('agent');
  });

  it('remembers that the user changed the page until the agent has seen it', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    await act(controls);
    controls.take(CHAT);
    controls.giveBack(CHAT);
    // Reading the console, for example, shows nothing of the page.
    expect(await act(controls)).toBe(true);
    expect(await act(controls)).toBe(true);
    controls.pageSeen(CHAT);
    expect(await act(controls)).toBe(false);
  });

  it('runs an action again when the user took control before it started', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT);
    const starts: boolean[] = [];
    const queued = controls.run(CHAT, undefined, async () => {
      if (!starts.length) controls.take(CHAT);
      starts.push(controls.changedByUser(CHAT));
      if (controls.owner(CHAT) === 'user') throw new ControlTakenError();
    });
    expect(await settled(queued)).toBe(false);
    controls.giveBack(CHAT);
    await queued;
    expect(starts).toEqual([false, true]);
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
    await act(controls);
    controls.take(CHAT);
    const waiting = act(controls);
    controls.endTurn(CHAT);
    await expect(waiting).rejects.toMatchObject({ code: 'CANCELLED' });
    expect(controls.owner(CHAT)).toBe('none');
    controls.beginTurn(CHAT);
    expect(await act(controls)).toBe(false);
  });

  it('an aborted request never takes control', async () => {
    const { controls } = setup();
    const abort = new AbortController();
    controls.beginTurn(CHAT);
    await act(controls);
    controls.take(CHAT);
    const waiting = act(controls, CHAT, abort.signal);
    abort.abort();
    await expect(waiting).rejects.toMatchObject({ code: 'CANCELLED' });
    await expect(act(controls, 'other', abort.signal)).rejects.toMatchObject({ code: 'CANCELLED' });
    expect([controls.owner(CHAT), controls.owner('other')]).toEqual(['user', 'none']);
  });

  it('stops waiting after the limit and leaves control with the user', async () => {
    vi.useFakeTimers();
    const { controls } = setup(1000);
    controls.beginTurn(CHAT);
    await act(controls);
    controls.take(CHAT);
    const waiting = expect(act(controls)).rejects.toMatchObject({ code: 'TIMEOUT' });
    await vi.advanceTimersByTimeAsync(1000);
    await waiting;
    expect(controls.owner(CHAT)).toBe('user');
  });

  it('keeps chats apart, also when one page is closed', async () => {
    const { controls } = setup();
    controls.beginTurn(CHAT); controls.beginTurn('other');
    await act(controls); await act(controls, 'other');
    controls.forget(CHAT);
    expect([controls.owner(CHAT), controls.owner('other')]).toEqual(['none', 'agent']);
    // The same turn may open the page again and must still keep control between actions.
    await act(controls);
    expect(controls.owner(CHAT)).toBe('agent');
  });
});
