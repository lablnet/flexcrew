import { describe, expect, it } from 'vitest';
import { BAR_SIZE, barBounds, barHeight } from './flexPilotBarLayout.js';

const mac = { x: 0, y: 25, width: 1440, height: 875 };

describe('where the Flex Pilot bar goes', () => {
  it('hangs under a menu-bar icon, centred on it but inside the screen', () => {
    expect(barBounds(mac, 300, { x: 1200, y: 0, width: 24, height: 24 })).toEqual({ x: 1022, y: 31, width: 380, height: 300 });
    expect(barBounds(mac, 300, { x: 1420, y: 0, width: 20, height: 24 })).toMatchObject({ x: 1440 - 6 - 380 });
  });

  it('opens upwards from an icon on a taskbar at the bottom', () => {
    const windows = { x: 0, y: 0, width: 1920, height: 1040 };
    expect(barBounds(windows, 300, { x: 1700, y: 1044, width: 24, height: 32 })).toEqual({ x: 1522, y: 1040 - 6 - 300, width: 380, height: 300 });
  });

  it('sits at the top centre of the display when there is no icon', () => {
    expect(barBounds(mac, 200)).toEqual({ x: 530, y: 25 + 72, width: 380, height: 200 });
  });

  it('grows with the page zoom, so zoomed content is neither cut off nor squeezed', () => {
    expect(barBounds(mac, 400, null, 1.5)).toMatchObject({ width: 570, height: 600 });
    expect(barHeight(600, mac, 1.5)).toBe(875 - 12);
    expect(barBounds(mac, 300, null, Number.NaN)).toMatchObject({ width: 380, height: 300 });
    expect(barBounds({ x: 0, y: 0, width: 500, height: 900 }, 300, null, 2)).toMatchObject({ width: 488 });
  });

  it('keeps its height between the limits and inside the work area', () => {
    expect(barHeight(10, mac)).toBe(BAR_SIZE.minHeight);
    expect(barHeight(5000, mac)).toBe(BAR_SIZE.maxHeight);
    expect(barHeight(Number.NaN, mac)).toBe(BAR_SIZE.minHeight);
    const small = { x: 0, y: 0, width: 800, height: 400 };
    expect(barHeight(5000, small)).toBe(400 - 12);
    const bounds = barBounds(small, 5000);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(400);
  });
});
