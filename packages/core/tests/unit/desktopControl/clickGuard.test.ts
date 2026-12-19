import { describe, expect, it } from 'vitest';
import {
  offAppMessage,
  offAppPoint,
  pressedPoints,
  windowAt,
  type StackedWindow,
} from '../../../src/services/desktopControl/clickGuard.js';

const notes: StackedWindow = { pid: 10, appName: 'Notes', bounds: { x: 100, y: 100, width: 600, height: 400 } };
const notesMenu: StackedWindow = { pid: 10, appName: 'Notes', bounds: { x: 650, y: 120, width: 200, height: 300 } };
const safari: StackedWindow = { pid: 20, appName: 'Safari', bounds: { x: 400, y: 300, width: 500, height: 400 } };

describe('pressedPoints', () => {
  const a = { x: 1, y: 2 };
  const b = { x: 3, y: 4 };
  it('checks where a press, click or scroll happens, and both ends of a drag', () => {
    for (const action of ['click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'mouse_down', 'scroll'] as const) {
      expect(pressedPoints(action, a, b)).toEqual([a]);
    }
    expect(pressedPoints('mouse_drag', a, b)).toEqual([a, b]);
  });

  it('never checks a release, a move or keys, so a held button can always be let go', () => {
    for (const action of ['mouse_up', 'mouse_move', 'type_text', 'press_key', 'wait', 'focus_app'] as const) {
      expect(pressedPoints(action, a, b)).toEqual([]);
    }
  });
});

describe('windowAt', () => {
  it('takes the front-most window and treats the right and bottom edges as outside', () => {
    expect(windowAt([safari, notes], { x: 450, y: 350 })).toBe(safari);
    expect(windowAt([notes, safari], { x: 450, y: 350 })).toBe(notes);
    expect(windowAt([notes], { x: 700, y: 200 })).toBeNull();
    expect(windowAt([], { x: 1, y: 1 })).toBeNull();
  });
});

describe('offAppPoint', () => {
  it('lets a click on the app through, also on its own open menu', () => {
    expect(offAppPoint([notesMenu, notes], [{ x: 200, y: 200 }, { x: 800, y: 200 }], 10)).toBeNull();
  });

  it('refuses a point where another app lies on top', () => {
    expect(offAppPoint([safari, notes], [{ x: 450, y: 350 }], 10)).toEqual({ point: { x: 450, y: 350 }, blocker: safari });
  });

  it('refuses a point in a gap, outside every window of the app', () => {
    expect(offAppPoint([notes], [{ x: 900, y: 900 }], 10)).toEqual({ point: { x: 900, y: 900 }, blocker: null });
  });

  it('refuses a drag that ends on another app', () => {
    const off = offAppPoint([safari, notes], [{ x: 200, y: 200 }, { x: 800, y: 600 }], 10);
    expect(off?.blocker).toBe(safari);
  });
});

describe('offAppMessage', () => {
  it('names the window in the way, or says the point is off the app', () => {
    expect(offAppMessage({ point: { x: 0, y: 0 }, blocker: safari }, 'Notes')).toBe("Nothing was clicked: Safari's window lies over Notes at that point.");
    expect(offAppMessage({ point: { x: 0, y: 0 }, blocker: null }, 'Notes')).toBe('Nothing was clicked: that point is not on a window of Notes.');
    expect(offAppMessage({ point: { x: 0, y: 0 }, blocker: { ...safari, appName: '' } }, ' ')).toContain("another app's window lies over the app");
  });
});
