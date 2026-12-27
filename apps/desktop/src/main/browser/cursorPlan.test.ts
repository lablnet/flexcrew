import { describe, expect, it } from 'vitest';
import { BrowserCommandSchema } from '@flexcrew/core/types/datahubBrowser.js';
import { cursorLabel, toOverlayPoint, travelMs } from './cursorPlan.js';

describe('agent cursor', () => {
  it('has a short label for every browser action', () => {
    for (const action of BrowserCommandSchema.shape.action.options) {
      expect(cursorLabel(action), action).toBeTruthy();
      expect(cursorLabel(action).length).toBeLessThan(20);
    }
  });

  it('travels longer for longer moves, within limits, and not at all with reduced motion', () => {
    const from = { x: 0, y: 0 };
    expect(travelMs(from, { x: 1, y: 0 }, false)).toBe(0);
    expect(travelMs(from, { x: 100, y: 0 }, false)).toBe(140);
    expect(travelMs(from, { x: 3000, y: 3000 }, false)).toBe(260);
    expect(travelMs(from, { x: 3000, y: 3000 }, true)).toBe(0);
  });

  it('follows page zoom and stays inside the view', () => {
    const size = { width: 800, height: 600 };
    expect(toOverlayPoint({ x: 100, y: 40 }, 1.25, size)).toEqual({ x: 125, y: 50 });
    expect(toOverlayPoint({ x: -20, y: 9999 }, 1, size)).toEqual({ x: 0, y: 599 });
  });
});
