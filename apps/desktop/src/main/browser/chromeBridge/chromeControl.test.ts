import { describe, expect, it, vi } from 'vitest';
import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';
import { ChromeControl, type ChromeControlRequest } from './chromeControl.js';
import { parseControlRequest } from './tabsUpdate.js';

const CHAT = 'chat';
const tick = () => new Promise((resolve) => setImmediate(resolve));

function setup() {
  const shown: string[] = [];
  let connected = () => {};
  let press: (request: ChromeControlRequest) => void = () => {};
  const control = new ChromeControl(
    {
      showControl: (owner) => { shown.push(owner); },
      onConnected: (listener) => { connected = listener; },
      onControlRequest: (listener) => { press = listener; },
    },
    () => {}
  );
  const sent: string[] = [];
  const execute = vi.fn(async (command: BrowserCommand) => { sent.push(command.action); return { did: command.action }; });
  const act = (action: BrowserCommand['action'], name = CHAT) => control.run(name, undefined, { action }, execute);
  return { control, shown, sent, act, connect: () => connected(), press: (request: ChromeControlRequest) => press(request) };
}

describe('ChromeControl', () => {
  it('shows the agent in Chrome from its first action until its turn ends', async () => {
    const { control, shown, act } = setup();
    control.beginTurn(CHAT);
    await act('navigate');
    await act('click');
    control.endTurn(CHAT);
    expect(shown).toEqual(['agent', 'none']);
  });

  it('waits while the user has control, and does not make the click that was waiting', async () => {
    const { control, sent, act, press } = setup();
    control.beginTurn(CHAT);
    await act('navigate');
    press('take');
    expect(control.owner(CHAT)).toBe('user');
    const held = act('click');
    await tick();
    expect(sent).toEqual(['navigate']);
    press('give-back');
    expect(await held).toMatchObject({ control: 'returned', did: 'snapshot' });
    expect(sent).toEqual(['navigate', 'snapshot']);
    expect(await act('click')).toEqual({ did: 'click' });
  });

  it('remembers the change through actions that do not show the page', async () => {
    const { control, act, press } = setup();
    control.beginTurn(CHAT);
    await act('navigate');
    press('take');
    press('give-back');
    // In Chrome scrolling only answers "done", so it is not proof that the agent has seen the page.
    for (const action of ['console_logs', 'list_tabs', 'scroll'] as const) await act(action);
    expect(await act('click')).toMatchObject({ control: 'returned' });
  });

  it('tells a reconnected extension who has control', async () => {
    const { control, shown, act, connect } = setup();
    connect();
    expect(shown).toEqual([]);
    control.beginTurn(CHAT);
    await act('navigate');
    connect();
    expect(shown).toEqual(['agent', 'agent']);
  });

  it('lets one chat use the tab at a time', async () => {
    const { control, sent, act } = setup();
    for (const name of ['a', 'b']) control.beginTurn(name);
    await act('navigate', 'a');
    await expect(act('navigate', 'b')).rejects.toThrow(/Another chat/);
    expect(sent).toEqual(['navigate']);
    control.endTurn('a');
    expect(await act('navigate', 'b')).toEqual({ did: 'navigate' });
  });
});

describe('parseControlRequest', () => {
  it('accepts only the two buttons', () => {
    expect(parseControlRequest({ type: 'control_request', request: 'take' })).toBe('take');
    expect(parseControlRequest({ type: 'control_request', request: 'give-back' })).toBe('give-back');
    for (const frame of [null, 'take', { request: 'take' }, { type: 'control_request', request: 'approve' }, { type: 'tabs_update', request: 'take' }])
      expect(parseControlRequest(frame)).toBeUndefined();
  });
});
