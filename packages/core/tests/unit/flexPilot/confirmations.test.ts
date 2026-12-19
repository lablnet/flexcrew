import { describe, expect, it } from 'vitest';
import {
  CONFIRM_COUNTDOWN_SECONDS,
  ConfirmationBroker,
  SafetyGate,
  countdownMs,
  parseLine,
  type CurrentState,
  type PendingConfirmation,
  type PilotCommand,
} from '../../../src/services/flexPilot/index.js';

/** A broker on a fake clock; `settleMs` 0 lets a yes count at once, as most cases here need. */
function setup(timeoutMs = 1000, settleMs = 0) {
  let now = 0;
  let nextId = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  let timerId = 0;
  const events: string[] = [];
  const pendings: PendingConfirmation[] = [];
  const broker = new ConfirmationBroker({
    now: () => now,
    newId: () => `c${++nextId}`,
    setTimer: (run, ms) => {
      timers.set(++timerId, { at: now + ms, run });
      return timerId;
    },
    clearTimer: (t) => timers.delete(t as number),
    notify: (e) => {
      if ('pending' in e) pendings.push(e.pending);
      events.push('pending' in e ? `ask ${e.pending.id} ${e.pending.summary}` : `end ${e.ended} ${e.how}`);
    },
    timeoutMs,
    settleMs,
  });
  const advance = (ms: number) => {
    now += ms;
    for (const [id, t] of [...timers]) if (t.at <= now) (timers.delete(id), t.run());
  };
  return { broker, events, pendings, advance, timers };
}

const binding = { pilotId: 'p1', generation: 3, commandIndex: 2, line: 'press #15', table: 't1', app: 'com.apple.finder' };
const current: CurrentState = { pilotId: 'p1', generation: 3, table: 't1', app: 'com.apple.finder' };

describe('ConfirmationBroker countdown', () => {
  it('ends a risky question as a no when its countdown runs out, long before the overall limit', async () => {
    const { broker, advance, events, pendings } = setup(60_000);
    const asked = broker.ask(binding, 'press Send', 'sends a message', { countdownMs: 5000 });
    expect(pendings[0]).toMatchObject({ countdownMs: 5000, expiresAt: 5000 });
    advance(4999);
    expect(events.at(-1)).toBe('ask c1 press Send');
    advance(1);
    expect(await asked).toBe(false);
    expect(events.at(-1)).toBe('end c1 timed_out');
  });

  it('never runs a countdown past the overall limit', () => {
    const { broker, pendings } = setup(1000);
    void broker.ask(binding, 's', 'r', { countdownMs: 5000 });
    expect(pendings[0]).toMatchObject({ countdownMs: 1000, expiresAt: 1000 });
  });

  it('stands still while held and runs on for what was left, within the overall limit', async () => {
    const { broker, advance, pendings } = setup(60_000);
    const asked = broker.ask(binding, 's', 'r', { countdownMs: 5000 });
    advance(2000);
    broker.hold('c1', true);
    expect(pendings.at(-1)).toMatchObject({ held: true, remainingMs: 3000, expiresAt: 60_000 });
    advance(30_000);
    broker.hold('c1', false);
    expect(pendings.at(-1)).toMatchObject({ held: false, expiresAt: 35_000 });
    expect(pendings.at(-1)?.remainingMs).toBeUndefined();
    advance(2999);
    expect(broker.open()).toHaveLength(1);
    advance(1);
    expect(await asked).toBe(false);
  });

  it('ends a question held too long as a no at the overall limit', async () => {
    const { broker, advance, events } = setup(10_000);
    const asked = broker.ask(binding, 's', 'r', { countdownMs: 3000 });
    broker.hold('c1', true);
    advance(10_000);
    expect(await asked).toBe(false);
    expect(events.at(-1)).toBe('end c1 timed_out');
  });

  it('ignores holding a question without a countdown, an unknown one and a repeated hold', () => {
    const { broker, pendings } = setup(60_000);
    void broker.ask(binding, 's', 'r');
    broker.hold('c1', true);
    broker.hold('nope', true);
    expect(pendings).toHaveLength(1);
    void broker.ask({ ...binding, pilotId: 'p2' }, 's', 'r', { countdownMs: 3000 });
    broker.hold('c2', false);
    broker.hold('c2', true);
    broker.hold('c2', true);
    expect(pendings.filter((p) => p.id === 'c2')).toHaveLength(2);
  });

  it('ignores a yes in the first moment, but a no counts at once', async () => {
    const { broker, advance } = setup(60_000, 500);
    const asked = broker.ask(binding, 's', 'r', { countdownMs: 5000 });
    expect(broker.answer('c1', true, current)).toBe('early');
    expect(broker.open()).toHaveLength(1);
    advance(500);
    expect(broker.answer('c1', true, current)).toBe('accepted');
    expect(await asked).toBe(true);
    const declined = broker.ask(binding, 's', 'r');
    expect(broker.answer('c2', false, current)).toBe('accepted');
    expect(await declined).toBe(false);
  });

  it('keeps the countdown setting inside its bounds', () => {
    expect(countdownMs(3)).toBe(3000);
    expect(countdownMs(0)).toBe(CONFIRM_COUNTDOWN_SECONDS.min * 1000);
    expect(countdownMs(99)).toBe(CONFIRM_COUNTDOWN_SECONDS.max * 1000);
    expect(countdownMs(2.6)).toBe(3000);
    expect(countdownMs(undefined)).toBe(CONFIRM_COUNTDOWN_SECONDS.default * 1000);
    expect(countdownMs(Number.NaN)).toBe(CONFIRM_COUNTDOWN_SECONDS.default * 1000);
  });
});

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
