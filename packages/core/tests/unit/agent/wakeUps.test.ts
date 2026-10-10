import { beforeEach, describe, expect, it } from 'vitest';
import { forgetBackgroundWork, hasBackgroundWork, pendingFinishedWork, takeFinishedWork, wakeMessage, wakeMessageSummary } from '../../../src/services/agent/backgroundWork.js';
import { WAKE_UP_LIMITS, cancelWakeUp, cancelWakeUpsFor, scheduleWakeUp, watchTaskOutput, type TaskOutputReader, type WakeUpClock } from '../../../src/services/agent/wakeUps.js';
import { PAGE_CONTENT_OPEN } from '../../../src/services/agent/untrustedContent.js';

/** A clock the test moves forward by hand. */
function fakeClock() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; action: () => void }>();
  const clock: WakeUpClock = {
    setTimeout: (action, ms) => { timers.set(next, { at: now + ms, action }); return next++; },
    clearTimeout: (handle) => { timers.delete(handle as number); },
  };
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at;
      timers.delete(due[0]);
      due[1].action();
    }
    now = until;
  };
  return { clock, advance, pending: () => timers.size };
}

/** A command's output the test appends to. */
function fakeOutput(initial = '') {
  const state = { text: initial, running: true };
  const reader: TaskOutputReader = {
    read: (position) => ({ text: state.text.slice(position), position: state.text.length }),
    running: () => state.running,
    tail: () => state.text.slice(-4000),
  };
  return { reader, state };
}

beforeEach(() => {
  for (const chat of ['code-1', 'code-2']) { cancelWakeUpsFor(chat); forgetBackgroundWork(chat); }
});

describe('wake_me_later', () => {
  it('tells the chat its own note when the time has passed, and not before', () => {
    const { clock, advance } = fakeClock();
    const set = scheduleWakeUp({ owner: 'code-1', minutes: 10, note: 'Check the deploy with `gh run view`.' }, clock);
    expect(set).toMatchObject({ ok: true, replaced: false });
    // The chat counts as working while it waits, so its host is kept.
    expect(hasBackgroundWork('code-1')).toBe(true);
    advance(10 * 60_000 - 1);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    advance(1);
    expect(hasBackgroundWork('code-1')).toBe(false);
    const text = wakeMessage(takeFinishedWork('code-1'));
    expect(text).toContain('The wake-up you set (');
    expect(text).toContain('Your note to yourself:\n\nCheck the deploy with `gh run view`.');
    expect(wakeMessageSummary(text)).toBe('Background work finished: a wake-up the agent set');
  });

  it('keeps one wake-up per chat: a new one replaces the old', () => {
    const { clock, advance, pending } = fakeClock();
    scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'first' }, clock);
    expect(scheduleWakeUp({ owner: 'code-1', minutes: 20, note: 'second' }, clock)).toMatchObject({ ok: true, replaced: true });
    expect(pending()).toBe(1);
    advance(5 * 60_000);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    advance(15 * 60_000);
    expect(pendingFinishedWork('code-1').map((item) => item.text)).toEqual(['second']);
  });

  it('reports nothing once it is cancelled, and keeps chats apart', () => {
    const { clock, advance, pending } = fakeClock();
    scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'mine' }, clock);
    scheduleWakeUp({ owner: 'code-2', minutes: 5, note: 'theirs' }, clock);
    expect(cancelWakeUp('code-1')).toBe(true);
    expect(cancelWakeUp('code-1')).toBe(false);
    expect(pending()).toBe(1);
    expect(hasBackgroundWork('code-1')).toBe(false);
    advance(5 * 60_000);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    expect(pendingFinishedWork('code-2')).toHaveLength(1);
  });

  it('refuses a delay outside its bounds, an empty note and an over-long one', () => {
    const { clock, pending } = fakeClock();
    expect(scheduleWakeUp({ owner: 'code-1', minutes: 0, note: 'x' }, clock).ok).toBe(false);
    expect(scheduleWakeUp({ owner: 'code-1', minutes: WAKE_UP_LIMITS.maxMinutes + 1, note: 'x' }, clock).ok).toBe(false);
    expect(scheduleWakeUp({ owner: 'code-1', minutes: Number.NaN, note: 'x' }, clock).ok).toBe(false);
    expect(scheduleWakeUp({ owner: 'code-1', minutes: 5, note: '   ' }, clock).ok).toBe(false);
    expect(scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'x'.repeat(WAKE_UP_LIMITS.noteChars + 1) }, clock).ok).toBe(false);
    expect(pending()).toBe(0);
    expect(hasBackgroundWork('code-1')).toBe(false);
  });
});

describe('watch_background_task', () => {
  const watch = (reader: TaskOutputReader, clock: WakeUpClock, extra: Partial<Parameters<typeof watchTaskOutput>[0]> = {}) =>
    watchTaskOutput({ owner: 'code-1', taskId: 'task_1', command: 'pnpm dev', text: 'ready on port', seconds: 30, ...extra }, reader, clock);

  it('wakes the chat when the text appears, with the output fenced as untrusted', () => {
    const { clock, advance } = fakeClock();
    const { reader, state } = fakeOutput('starting…\n');
    expect(watch(reader, clock)).toMatchObject({ ok: true, seconds: 30 });
    advance(1000);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    state.text += 'ready on port 3000\n';
    advance(WAKE_UP_LIMITS.watchPollMs);
    const [found] = pendingFinishedWork('code-1');
    expect(found).toMatchObject({ kind: 'watch', outcome: 'finished', title: 'pnpm dev', detail: 'ready on port' });
    const text = wakeMessage(takeFinishedWork('code-1'));
    expect(text).toContain('the command `pnpm dev` printed the text you were waiting for ("ready on port")');
    expect(text).toContain(PAGE_CONTENT_OPEN);
    expect(wakeMessageSummary(text)).toBe('Background work finished: pnpm dev');
    expect(hasBackgroundWork('code-1')).toBe(false);
  });

  it('finds a text that arrives split across two reads', () => {
    const { clock, advance } = fakeClock();
    const { reader, state } = fakeOutput('');
    watch(reader, clock);
    state.text += 'server ready on';
    advance(WAKE_UP_LIMITS.watchPollMs);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    state.text += ' port 3000';
    advance(WAKE_UP_LIMITS.watchPollMs);
    expect(pendingFinishedWork('code-1')).toHaveLength(1);
  });

  it('says so when the time runs out first', () => {
    const { clock, advance } = fakeClock();
    const { reader } = fakeOutput('still compiling\n');
    watch(reader, clock, { seconds: 10 });
    advance(10_000 + WAKE_UP_LIMITS.watchPollMs);
    expect(pendingFinishedWork('code-1')).toMatchObject([{ outcome: 'failed', detail: 'ready on port' }]);
    expect(wakeMessage(takeFinishedWork('code-1'))).toContain('did not print "ready on port" in the time you gave');
  });

  it('reports nothing when the command ends without the text: its own end is the news', () => {
    const { clock, advance, pending } = fakeClock();
    const { reader, state } = fakeOutput('boom\n');
    watch(reader, clock);
    state.running = false;
    advance(WAKE_UP_LIMITS.watchPollMs);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    expect(pending()).toBe(0);
    expect(hasBackgroundWork('code-1')).toBe(false);
  });

  it('refuses a command that is not running, bad input and too many watches', () => {
    const { clock } = fakeClock();
    const stopped = fakeOutput('');
    stopped.state.running = false;
    expect(watch(stopped.reader, clock).ok).toBe(false);
    const { reader } = fakeOutput('');
    expect(watch(reader, clock, { text: '  ' }).ok).toBe(false);
    expect(watch(reader, clock, { text: 'x'.repeat(WAKE_UP_LIMITS.watchTextChars + 1) }).ok).toBe(false);
    expect(watch(reader, clock, { seconds: 1 }).ok).toBe(false);
    expect(watch(reader, clock, { seconds: WAKE_UP_LIMITS.maxWatchSeconds + 1 }).ok).toBe(false);
    for (let index = 0; index < WAKE_UP_LIMITS.watchesPerChat; index++) expect(watch(reader, clock).ok).toBe(true);
    expect(watch(reader, clock).ok).toBe(false);
  });

  it('is cancelled with everything else the chat asked to be woken for', () => {
    const { clock, advance, pending } = fakeClock();
    const { reader, state } = fakeOutput('');
    watch(reader, clock);
    scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'check' }, clock);
    cancelWakeUpsFor('code-1');
    state.text += 'ready on port 1';
    advance(10 * 60_000);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    expect(pending()).toBe(0);
    expect(hasBackgroundWork('code-1')).toBe(false);
  });
});
