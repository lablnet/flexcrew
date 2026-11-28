import { describe, expect, it } from 'vitest';
import { ConfirmationBroker, SafetyGate, parseLine, type CurrentState, type PilotCommand } from '../../../src/services/flexPilot/index.js';

function setup(timeoutMs = 1000) {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let timerId = 0;
  const events: string[] = [];
  const broker = new ConfirmationBroker({
    now: () => now,
    newId: () => `c${++nextId}`,
    setTimer: (run, ms) => {
      timers.set(++timerId, { at: now + ms, run });
      return timerId;
    },
    clearTimer: (t) => timers.delete(t as number),
    notify: (e) => events.push('pending' in e ? `ask ${e.pending.id} ${e.pending.summary}` : `end ${e.ended} ${e.how}`),
    timeoutMs,
  });
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...timers]) if (t.at <= now) (timers.delete(id), t.run());
  };
  return { broker, events, advance, timers };
}

const binding = { pilotId: 'p1', generation: 3, commandIndex: 2, line: 'press #15', table: 't1', app: 'com.apple.finder' };
const current: CurrentState = { pilotId: 'p1', generation: 3, table: 't1', app: 'com.apple.finder' };

describe('ConfirmationBroker', () => {
  it('accepts a matching yes and a matching no', async () => {
    const { broker, events } = setup();
    const yes = broker.ask(binding, 'press #15 (button "Delete selected")', 'target is button "Delete selected"');
    expect(broker.answer('c1', true, current)).toBe('accepted');
    expect(await yes).toBe(true);
    const no = broker.ask(binding, 's', 'r');
    expect(broker.answer('c2', false, current)).toBe('accepted');
    expect(await no).toBe(false);
    expect(events).toEqual(['ask c1 press #15 (button "Delete selected")', 'end c1 approved', 'ask c2 s', 'end c2 declined']);
  });

  it.each<[string, Partial<CurrentState>]>([
    ['another pilot', { pilotId: 'p2' }],
    ['a newer generation', { generation: 4 }],
    ['another element table', { table: 't2' }],
    ['another app', { app: 'com.apple.mail' }],
  ])('refuses a yes from %s and ends the question as a no', async (_label, change) => {
    const { broker } = setup();
    const asked = broker.ask(binding, 's', 'r');
    expect(broker.answer('c1', true, { ...current, ...change })).toBe('stale');
    expect(await asked).toBe(false);
    expect(broker.answer('c1', true, current)).toBe('unknown');
  });

  it('counts silence as no', async () => {
    const { broker, advance, events } = setup(1000);
    const asked = broker.ask(binding, 's', 'r');
    advance(999);
    expect(broker.open()).toHaveLength(1);
    advance(1);
    expect(await asked).toBe(false);
    expect(events.at(-1)).toBe('end c1 timed_out');
  });

  it('keeps one question per pilot', async () => {
    const { broker } = setup();
    const first = broker.ask(binding, 'a', 'r');
    const other = broker.ask({ ...binding, pilotId: 'p2' }, 'b', 'r');
    const second = broker.ask({ ...binding, commandIndex: 3 }, 'c', 'r');
    expect(await first).toBe(false);
    expect(broker.open('p1').map((p) => p.summary)).toEqual(['c']);
    broker.cancel('p1');
    expect(await second).toBe(false);
    expect(broker.open().map((p) => p.summary)).toEqual(['b']);
    broker.cancelAll();
    expect(await other).toBe(false);
    expect(broker.open()).toEqual([]);
  });

  it('only a literal true approves, and an unknown id changes nothing', async () => {
    const { broker } = setup();
    const asked = broker.ask(binding, 's', 'r');
    expect(broker.answer('nope', true, current)).toBe('unknown');
    expect(broker.answer('c1', 'yes' as unknown as boolean, current)).toBe('accepted');
    expect(await asked).toBe(false);
  });

  it('freezes the binding it was asked with', () => {
    const { broker } = setup();
    const b = { ...binding };
    void broker.ask(b, 's', 'r');
    b.generation = 99;
    expect(broker.open()[0].binding.generation).toBe(3);
    expect(Object.isFrozen(broker.open()[0].binding)).toBe(true);
  });

  it('binds what the gate asks about to the state at the time of asking', async () => {
    const { broker } = setup();
    let state: CurrentState = { pilotId: 'p1', generation: 1 };
    const gate = new SafetyGate({ platform: 'darwin', textRules: () => null });
    const cmd = parseLine('press cmd+delete', { width: 10, height: 10, index: 4 }) as PilotCommand;
    const verdict = gate.finalize(cmd, { action: 'confirm', reason: 'deletes: cmd+delete' }, broker.portFor(() => state));
    expect(broker.open()[0]).toMatchObject({ summary: 'press cmd+delete', reason: 'deletes: cmd+delete', binding: { generation: 1, commandIndex: 4, line: 'press cmd+delete' } });
    state = { pilotId: 'p1', generation: 2 }; // Stop and start again
    expect(broker.answer(broker.open()[0].id, true, state)).toBe('stale');
    expect(await verdict).toMatchObject({ action: 'deny', reason: 'deletes: cmd+delete (not confirmed)' });
  });
});
