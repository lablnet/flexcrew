import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TurnStatusLine } from '../components/TurnStatusLine.js';
import { rekeyTurnTimer, resetTurnTimers, useTurnTimer } from '../hooks/useTurnTimer.js';
import { createTurnClockStore } from './turnClockStore.js';
import { IDLE_CLOCK, formatElapsed, leaveClock, nextClock, turnTimerText } from './turnTimer.js';

describe('formatElapsed', () => {
  it('shows seconds, then minutes and seconds, then hours and minutes', () => {
    expect(formatElapsed(0)).toBe('0s');
    expect(formatElapsed(8_900)).toBe('8s');
    expect(formatElapsed(65_000)).toBe('1m 05s');
    expect(formatElapsed(3_599_000)).toBe('59m 59s');
    expect(formatElapsed(3_720_000)).toBe('1h 02m');
    expect(formatElapsed(-5)).toBe('0s');
  });
});

describe('nextClock', () => {
  it('starts on the first busy observation and keeps the start on later ones', () => {
    const started = nextClock(IDLE_CLOCK, true, 1000);
    expect(started.startedAt).toBe(1000);
    const later = nextClock(started, true, 2000);
    expect(later).toBe(started);
  });

  it('records how long a watched turn took', () => {
    let clock = nextClock(IDLE_CLOCK, true, 0);
    clock = nextClock(clock, true, 64_000);
    clock = nextClock(clock, false, 65_000);
    expect(clock).toEqual({ startedAt: null, away: false, lastDurationMs: 65_000 });
    expect(turnTimerText(clock, 99_000)).toEqual({ running: false, text: 'Took 1m 05s' });
  });

  it('gives no duration to a turn that ended while its chat was off screen', () => {
    const away = leaveClock(nextClock(IDLE_CLOCK, true, 0));
    const clock = nextClock(away, false, 90_000);
    expect(clock.lastDurationMs).toBeNull();
    expect(turnTimerText(clock, 90_000)).toBeNull();
  });

  it('keeps an exact duration when the chat came back before the turn ended, however long it was away', () => {
    const back = nextClock(leaveClock(nextClock(IDLE_CLOCK, true, 0)), true, 120_000);
    expect(nextClock(back, false, 125_000).lastDurationMs).toBe(125_000);
    expect(leaveClock(IDLE_CLOCK)).toBe(IDLE_CLOCK);
  });

  it('keeps the previous duration while the next turn runs, and ignores idle observations', () => {
    const done = nextClock(nextClock(IDLE_CLOCK, true, 0), false, 3000);
    expect(nextClock(done, false, 9000)).toBe(done);
    expect(nextClock(done, true, 9000)).toMatchObject({ startedAt: 9000, lastDurationMs: 3000 });
  });
});

describe('turnTimerText', () => {
  it('counts the running turn and hides very short finished turns', () => {
    expect(turnTimerText(nextClock(IDLE_CLOCK, true, 0), 12_400)).toEqual({ running: true, text: '12s' });
    expect(turnTimerText(nextClock(nextClock(IDLE_CLOCK, true, 0), false, 400), 400)).toBeNull();
    expect(turnTimerText(IDLE_CLOCK, 0)).toBeNull();
  });
});

describe('useTurnTimer', () => {
  afterEach(() => {
    resetTurnTimers();
    vi.useRealTimers();
  });

  const render = (processing: boolean, key: string, status?: string) =>
    renderToStaticMarkup(createElement(function Probe() {
      return createElement(TurnStatusLine, { timer: useTurnTimer(processing, key), status });
    }));

  it('keeps a running clock across remounts and keeps chats apart', () => {
    vi.useFakeTimers({ now: 0 });
    render(true, 'a');
    vi.setSystemTime(3_000);
    render(true, 'a');
    vi.setSystemTime(7_000);
    expect(render(true, 'a', 'Reading files')).toContain('Reading files');
    expect(render(true, 'a')).toContain('>7s<');
    expect(render(true, 'b')).toContain('>0s<');
    vi.setSystemTime(8_000);
    expect(render(false, 'a')).toContain('Took 8s');
  });

  it('carries a new chat’s clock over to its real id', () => {
    vi.useFakeTimers({ now: 0 });
    render(true, 'new');
    vi.setSystemTime(2_000);
    rekeyTurnTimer('new', 'chat-1');
    expect(render(true, 'chat-1')).toContain('>2s<');
    expect(render(false, 'new')).toBe('');
  });
});

describe('turn clock store', () => {
  it('keeps one clock per chat, forgets a deleted one and moves one to a new key', () => {
    const store = createTurnClockStore();
    store.observe('a', true, 1000);
    store.observe('b', true, 2000);
    expect(store.observe('a', true, 5000).startedAt).toBe(1000);
    store.forget('a');
    expect(store.observe('a', true, 6000).startedAt).toBe(6000);
    store.rekey('b', 'c');
    expect(store.observe('c', true, 7000).startedAt).toBe(2000);
    expect(store.observe('b', false, 7000)).toEqual(IDLE_CLOCK);
  });

  it('drops the chat seen longest ago when it is full', () => {
    const store = createTurnClockStore(2);
    store.observe('a', true, 1);
    store.observe('b', true, 2);
    store.observe('a', true, 3);
    store.observe('c', true, 4);
    expect(store.observe('a', true, 5).startedAt).toBe(1);
    expect(store.observe('b', true, 6).startedAt).toBe(6);
  });

  it('marks a running turn as away when its chat leaves the screen', () => {
    const store = createTurnClockStore();
    store.observe('a', true, 1000);
    store.leave('a');
    expect(store.observe('a', false, 9000).lastDurationMs).toBeNull();
  });
});
