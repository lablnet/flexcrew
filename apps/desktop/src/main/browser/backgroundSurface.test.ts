import { describe, expect, it } from 'vitest';
import { INITIAL_SURFACE, commandFinished, commandStarted, surfaceMode } from './backgroundSurface.js';

describe('background surface mode', () => {
  it('is hidden until a command runs, and hidden again when it ends', () => {
    expect(surfaceMode(INITIAL_SURFACE)).toBe('hidden');
    const running = commandStarted(INITIAL_SURFACE);
    expect(surfaceMode(running)).toBe('exposed');
    expect(surfaceMode(commandFinished(running))).toBe('hidden');
  });

  it('stays exposed until every overlapping command has finished', () => {
    const two = commandStarted(commandStarted(INITIAL_SURFACE));
    expect(surfaceMode(commandFinished(two))).toBe('exposed');
    expect(surfaceMode(commandFinished(commandFinished(two)))).toBe('hidden');
    // A stray finish never drives the count negative.
    expect(commandFinished(INITIAL_SURFACE).running).toBe(0);
  });

  it('never mutates the state it is given', () => {
    commandStarted(INITIAL_SURFACE);
    expect(INITIAL_SURFACE).toEqual({ running: 0 });
  });
});
