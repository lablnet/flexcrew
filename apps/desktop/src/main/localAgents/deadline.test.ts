import { describe, expect, it } from 'vitest';
import { deadlineMessage, startCliDeadline, type DeadlineClock, type DeadlineReason } from './deadline.js';

/** A clock whose time moves only when the test says so. */
function fakeClock() {
  let now = 0;
  let next = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const clock: DeadlineClock = {
    now: () => now,
    setTimeout: (run, ms) => { const id = ++next; timers.set(id, { at: now + ms, run }); return id; },
    clearTimeout: (id) => { timers.delete(id as number); },
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      now = due[1].at;
      due[1].run();
    }
    now = end;
  };
  return { clock, advance };
}

const MIN = 60_000;

function start(limits = { idleMs: 5 * MIN, maxMs: 60 * MIN }) {
  const { clock, advance } = fakeClock();
  const reasons: DeadlineReason[] = [];
  const deadline = startCliDeadline(reason => reasons.push(reason), limits, clock);
  return { deadline, advance, reasons };
}

describe('startCliDeadline', () => {
  it('keeps a turn going for as long as the CLI keeps working', () => {
    const { deadline, advance, reasons } = start();
    for (let minute = 0; minute < 30; minute++) { advance(MIN); deadline.touch(); }
    expect(reasons).toEqual([]);
  });

  it('stops a turn that has been quiet for the idle time', () => {
    const { deadline, advance, reasons } = start();
    advance(4 * MIN); deadline.touch();
    advance(5 * MIN);
    expect(reasons).toEqual(['idle']);
  });

  it('does not count a long FlexCrew tool call as quiet', () => {
    const { deadline, advance, reasons } = start();
    deadline.setBusy(true);
    advance(20 * MIN);
    expect(reasons).toEqual([]);
    deadline.setBusy(false);
    advance(5 * MIN);
    expect(reasons).toEqual(['idle']);
  });

  it('ends a turn that never finishes at the ceiling, leaving out time spent waiting for the user', () => {
    const { deadline, advance, reasons } = start({ idleMs: 5 * MIN, maxMs: 10 * MIN });
    advance(4 * MIN); deadline.touch();
    deadline.setWaiting(true);
    advance(8 * MIN); // the user takes their time; this does not count
    deadline.setWaiting(false);
    advance(4 * MIN); deadline.touch();
    expect(reasons).toEqual([]);
    advance(2 * MIN);
    expect(reasons).toEqual(['ceiling']);
  });

  it('gives up on an unanswered question after the response time', () => {
    const { deadline, advance, reasons } = start();
    deadline.setWaiting(true);
    advance(10 * MIN);
    expect(reasons).toEqual(['waiting']);
  });

  it('does nothing after it is disposed', () => {
    const { deadline, advance, reasons } = start();
    deadline.dispose();
    advance(120 * MIN);
    expect(reasons).toEqual([]);
  });
});

describe('deadlineMessage', () => {
  it('says what happened and how to go on', () => {
    expect(deadlineMessage('Claude Code', 'idle')).toContain('stopped responding for five minutes');
    expect(deadlineMessage('Claude Code', 'ceiling')).toContain('after an hour');
    expect(deadlineMessage('Claude Code', 'idle')).toContain('continue');
  });
});
