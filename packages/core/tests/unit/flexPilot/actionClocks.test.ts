import { describe, expect, it } from 'vitest';
import {
  PILOT_CLOCKS,
  TimingLog,
  actionClocks,
  createSessionClock,
  formatClocks,
  type ActionTiming,
} from '../../../src/services/flexPilot/index.js';

const FULL = {
  frameAt: 100,
  requestAt: 112.34,
  headersAt: 152.34,
  lineStartAt: 462,
  lineDoneAt: 467,
  dispatchedAt: 469.06,
  appResponseAt: 520,
  feedbackAt: 900,
};

describe('action clocks', () => {
  it('names exactly six clocks', () => {
    expect(PILOT_CLOCKS).toEqual(['observation', 'transport', 'inference', 'dispatch', 'app_response', 'feedback']);
  });

  it('derives each clock to 0.1 ms', () => {
    expect(actionClocks(FULL)).toEqual({
      observation: 12.3,
      transport: 40,
      inference: 309.7,
      dispatch: 2.1,
      app_response: 50.9,
      feedback: 380,
      line: 5,
      total: 369.1,
    });
  });

  it('leaves clocks with a missing mark empty, and counts inference from the request without headers', () => {
    const clocks = actionClocks({ requestAt: 10, lineStartAt: 50 });
    expect(clocks.inference).toBe(40);
    expect(clocks.transport).toBeNull();
    expect(clocks.observation).toBeNull();
    expect(clocks.app_response).toBeNull();
  });

  it('formats one log line', () => {
    expect(formatClocks(actionClocks(FULL))).toBe('obs=12 net=40 inf=310 line=5 disp=2 app=51 fb=380 total=369 ms');
    expect(formatClocks(actionClocks({}))).toBe('obs=- net=- inf=- line=- disp=- app=- fb=- total=- ms');
  });

  it('measures from the session start on an injected monotonic source', () => {
    let t = 5000;
    const clock = createSessionClock(() => t);
    expect(clock.now()).toBe(0);
    t = 5250;
    expect(clock.now()).toBe(250);
  });
});

describe('TimingLog', () => {
  const timing = (index: number, dispatch: number, outcome: ActionTiming['outcome'] = 'dispatched'): ActionTiming => ({
    turn: 1,
    index,
    verb: 'click',
    outcome,
    marks: { lineDoneAt: 0, dispatchedAt: dispatch },
  });

  it('keeps only the newest records up to its limit', () => {
    const log = new TimingLog(3);
    for (let i = 0; i < 5; i++) log.record(timing(i, i));
    expect(log.entries().map((e) => e.index)).toEqual([2, 3, 4]);
  });

  it('stores copies, so callers cannot change what was recorded', () => {
    const log = new TimingLog();
    const item = timing(0, 5);
    log.record(item);
    item.marks.dispatchedAt = 999;
    (log.entries()[0].marks as { dispatchedAt?: number }).dispatchedAt = 777;
    expect(log.entries()[0].marks.dispatchedAt).toBe(5);
  });

  it('summarizes p50 and p95 per clock and counts outcomes, failures included', () => {
    const log = new TimingLog();
    for (let i = 1; i <= 20; i++) log.record(timing(i, i * 10, i === 20 ? 'failed' : 'dispatched'));
    const summary = log.summary();
    expect(summary.dispatch).toEqual({ count: 20, p50: 100, p95: 190, max: 200 });
    expect(summary.app_response).toEqual({ count: 0, p50: 0, p95: 0, max: 0 });
    expect(log.outcomes()).toEqual({ dispatched: 19, failed: 1 });
  });

  it('holds no command text', () => {
    const log = new TimingLog();
    log.record(timing(0, 1));
    expect(Object.keys(log.entries()[0]).sort()).toEqual(['index', 'marks', 'outcome', 'turn', 'verb']);
  });

  it('refuses a meaningless limit', () => {
    expect(() => new TimingLog(0)).toThrow();
    expect(() => new TimingLog(1.5)).toThrow();
  });
});
