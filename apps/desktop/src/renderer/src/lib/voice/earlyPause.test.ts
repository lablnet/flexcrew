import { describe, expect, it } from 'vitest';
import { EARLY_PAUSE, EarlyPause } from './earlyPause.js';

const LOUD = 0.2;
const QUIET = 0.005;

describe('EarlyPause', () => {
  it('starts once a pause follows speech, and only once', () => {
    const pause = new EarlyPause();
    expect(pause.feed(LOUD, 0)).toBe('none');
    expect(pause.feed(QUIET, 100)).toBe('none');
    expect(pause.feed(QUIET, 100 + EARLY_PAUSE.pauseMs - 1)).toBe('none');
    expect(pause.feed(QUIET, 100 + EARLY_PAUSE.pauseMs)).toBe('start');
    expect(pause.feed(QUIET, 900)).toBe('none');
  });

  it('never starts on quiet before any speech', () => {
    const pause = new EarlyPause();
    expect(pause.feed(QUIET, 0)).toBe('none');
    expect(pause.feed(QUIET, 2000)).toBe('none');
  });

  it('drops the early start when the speaker goes on, even softly, and can start again', () => {
    const pause = new EarlyPause();
    pause.feed(LOUD, 0);
    pause.feed(QUIET, 10);
    expect(pause.feed(QUIET, 300)).toBe('start');
    expect(pause.feed(0.03, 320)).toBe('resumed');
    expect(pause.feed(QUIET, 330)).toBe('none');
    expect(pause.feed(QUIET, 600)).toBe('start');
  });

  it('a short breath between words starts nothing', () => {
    const pause = new EarlyPause();
    pause.feed(LOUD, 0);
    pause.feed(QUIET, 10);
    expect(pause.feed(LOUD, 150)).toBe('none');
    expect(pause.feed(QUIET, 200)).toBe('none');
  });

  it("judges quiet by the room's own level when given one", () => {
    const pause = new EarlyPause();
    pause.feed(LOUD, 0, 0.06);
    expect(pause.feed(0.05, 10, 0.06)).toBe('none');
    expect(pause.feed(0.05, 300, 0.06)).toBe('start');
    expect(pause.feed(0.07, 310, 0.06)).toBe('resumed');
  });

  it('forgets everything on reset', () => {
    const pause = new EarlyPause();
    pause.feed(LOUD, 0);
    pause.reset();
    expect(pause.feed(QUIET, 0)).toBe('none');
    expect(pause.feed(QUIET, 1000)).toBe('none');
  });
});
