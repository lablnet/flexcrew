import { describe, expect, it, vi } from 'vitest';
import {
  PilotSessionMachine,
  createPilotSession,
  isRunning,
  pilotTransition,
  type PilotEvent,
  type PilotSessionState,
} from '../../../src/services/flexPilot/index.js';

function run(state: PilotSessionState, ...events: PilotEvent[]) {
  let s = state;
  const refusals: Array<string | undefined> = [];
  for (const e of events) {
    const t = pilotTransition(s, e);
    refusals.push(t.refused);
    s = t.state;
  }
  return { state: s, refusals };
}

const base = () => createPilotSession('p1', 'background', 'com.apple.finder');
const ask = (text = 'find Jev'): PilotEvent => ({ type: 'request', text, origin: 'user' });

describe('pilot session', () => {
  it('runs a task through its phases', () => {
    const { state, refusals } = run(
      base(),
      { type: 'listen' },
      ask(),
      { type: 'planned', generation: 1 },
      { type: 'step', generation: 1 },
      { type: 'confirm', generation: 1 },
      { type: 'answered', generation: 1 },
      { type: 'step', generation: 1 },
      { type: 'finished', generation: 1, ok: true, note: 'Found Jev' },
    );
    expect(refusals.every((r) => r === undefined)).toBe(true);
    expect(state).toMatchObject({ phase: 'done', steps: 2, note: 'Found Jev', generation: 1, task: { id: 1, text: 'find Jev', origin: 'user' } });
  });

  it('refuses events from an earlier generation after Stop or pause', () => {
    const started = run(base(), ask()).state;
    const stopped = run(started, { type: 'stop' }).state;
    expect(stopped).toMatchObject({ phase: 'idle', task: null, generation: 2 });
    for (const e of [
      { type: 'planned', generation: 1 },
      { type: 'step', generation: 1 },
      { type: 'confirm', generation: 1 },
      { type: 'finished', generation: 1, ok: true },
    ] as PilotEvent[]) {
      expect(pilotTransition(stopped, e).refused).toBe('stale');
    }
    const paused = run(started, { type: 'planned', generation: 1 }, { type: 'pause', reason: 'takeover' }).state;
    expect(paused).toMatchObject({ phase: 'paused', note: 'You took over', generation: 2 });
    expect(pilotTransition(paused, { type: 'step', generation: 1 }).refused).toBe('stale');
    expect(run(paused, { type: 'resume' }).state).toMatchObject({ phase: 'idle', note: '' });
  });

  it('refuses a second request while one runs, and accepts it after Stop', () => {
    const started = run(base(), ask()).state;
    expect(pilotTransition(started, ask('other')).refused).toBe('busy');
    expect(pilotTransition(started, { type: 'listen' }).refused).toBe('busy');
    const corrected = run(started, { type: 'stop' }, ask('other')).state;
    expect(corrected).toMatchObject({ phase: 'thinking', generation: 3, task: { id: 2, text: 'other' } });
  });

  it('validates requests', () => {
    expect(pilotTransition(base(), ask('   ')).refused).toBe('empty_request');
    expect(pilotTransition(base(), ask('x'.repeat(4001))).refused).toBe('invalid');
    expect(pilotTransition(base(), { type: 'request', text: 'x', origin: 'admin' as never }).refused).toBe('invalid');
    expect(pilotTransition(base(), { type: 'request', text: 7 as never, origin: 'user' }).refused).toBe('empty_request');
  });

  it('needs consent for Drive, for the one app it was given for', () => {
    let s = run(base(), { type: 'mode', mode: 'drive' }).state;
    expect(pilotTransition(s, ask()).refused).toBe('drive_consent');
    expect(pilotTransition(s, { type: 'consent', app: 'com.apple.mail', given: true }).refused).toBe('stale');
    s = run(s, { type: 'consent', app: 'com.apple.finder', given: true }).state;
    expect(pilotTransition(s, ask()).refused).toBeUndefined();
    s = run(s, { type: 'target', app: 'com.apple.mail' }).state;
    expect(s.driveConsent).toBe(false);
    expect(pilotTransition(s, ask()).refused).toBe('drive_consent');
  });

  it('changes mode and target only while nothing runs', () => {
    const started = run(base(), ask()).state;
    expect(pilotTransition(started, { type: 'mode', mode: 'drive' }).refused).toBe('busy');
    expect(pilotTransition(started, { type: 'target', app: null }).refused).toBe('busy');
    expect(pilotTransition(started, { type: 'consent', app: 'com.apple.finder', given: true }).refused).toBe('busy');
    expect(pilotTransition(started, { type: 'consent', app: 'com.apple.finder', given: false }).refused).toBeUndefined();
    expect(pilotTransition(base(), { type: 'mode', mode: 'act' as never }).refused).toBe('invalid');
    expect(pilotTransition(base(), { type: 'target', app: '  ' }).refused).toBe('invalid');
  });

  it('lets a running Background task with no app adopt the app it opened, and nothing else', () => {
    const whole = () => createPilotSession('p1', 'background', null);
    const adopt: PilotEvent = { type: 'adopt', app: 'Notes' };
    expect(pilotTransition(run(whole(), ask()).state, adopt).state.targetApp).toBe('Notes');
    // Not before a task runs, not for a task that has an app, not in another mode, not with no name.
    expect(pilotTransition(whole(), adopt).refused).toBe('busy');
    expect(pilotTransition(run(base(), ask()).state, adopt).refused).toBe('busy');
    expect(pilotTransition(run(createPilotSession('p1', 'drive', null), ask()).state, adopt).refused).toBe('busy');
    expect(pilotTransition(run(whole(), ask()).state, { type: 'adopt', app: ' ' }).refused).toBe('invalid');
  });

  it('plans again within the same generation, never after Stop', () => {
    const working = run(base(), ask(), { type: 'planned', generation: 1 }).state;
    expect(run(working, { type: 'replan', generation: 1 }).state.phase).toBe('thinking');
    expect(pilotTransition(working, { type: 'replan', generation: 0 }).refused).toBe('stale');
    const stopped = run(working, { type: 'stop' }).state;
    expect(pilotTransition(stopped, { type: 'replan', generation: 2 }).refused).toBe('not_running');
  });

  it('marks a failed task and caps its note', () => {
    const { state } = run(base(), ask(), { type: 'finished', generation: 1, ok: false, note: `  ${'n'.repeat(500)}` });
    expect(state.phase).toBe('error');
    expect(state.note).toHaveLength(200);
    expect(isRunning(state)).toBe(false);
  });

  it('keeps states immutable and rejects a bad start', () => {
    const s = base();
    expect(Object.isFrozen(s)).toBe(true);
    pilotTransition(s, ask());
    expect(s.phase).toBe('idle');
    expect(() => createPilotSession('', 'background')).toThrow();
    expect(() => createPilotSession('p', 'act' as never)).toThrow();
  });
});

describe('PilotSessionMachine', () => {
  it('tells listeners about changes only, and survives a failing listener', () => {
    const m = new PilotSessionMachine(base());
    const heard = vi.fn();
    m.subscribe(() => {
      throw new Error('bad listener');
    });
    const off = m.subscribe(heard);
    expect(m.dispatch(ask())).toBeUndefined();
    expect(m.dispatch(ask())).toBe('busy');
    expect(heard).toHaveBeenCalledTimes(1);
    off();
    m.dispatch({ type: 'stop' });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(m.state.phase).toBe('idle');
  });
});
