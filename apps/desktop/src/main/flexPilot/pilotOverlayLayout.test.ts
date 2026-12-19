import { describe, expect, it } from 'vitest';
import type { OverlayShape } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';
import { displayOf, scenesByDisplay, shapeAnchor, shapesOnDisplay } from './pilotOverlayLayout.js';

const shapes: OverlayShape[] = [
  { id: 'a', color: '#ff9500', kind: 'box', at: { x: 1500, y: 300 }, w: 40, h: 20 },
  { id: 'b', color: '#ff9500', kind: 'arrow', from: { x: 1450, y: 250 }, to: { x: 1500, y: 300 } },
  { id: 'c', color: '#ff9500', kind: 'stroke', points: [{ x: 1440, y: 200 }, { x: 1460, y: 210 }], width: 4 },
];

describe('the overlay layout', () => {
  it('anchors each shape where it starts', () => {
    expect(shapes.map(shapeAnchor)).toEqual([{ x: 1500, y: 300 }, { x: 1450, y: 250 }, { x: 1440, y: 200 }]);
  });

  it('moves shapes into the window of the display they are on', () => {
    const onSecond = shapesOnDisplay(shapes, { id: 2, x: 1440, y: 0, width: 1920, height: 1080 });
    expect(onSecond[0]).toMatchObject({ at: { x: 60, y: 300 }, w: 40 });
    expect(onSecond[1]).toMatchObject({ from: { x: 10, y: 250 }, to: { x: 60, y: 300 } });
    expect(onSecond[2]).toMatchObject({ points: [{ x: 0, y: 200 }, { x: 20, y: 210 }] });
    // The scene itself is not changed.
    expect(shapes[0]).toMatchObject({ at: { x: 1500, y: 300 } });
  });

  it('splits a scene across displays, each shape on the display its anchor is on', () => {
    const left = { id: 1, x: 0, y: 0, width: 1440, height: 900 };
    const right = { id: 2, x: 1440, y: 0, width: 1920, height: 1080 };
    const split = scenesByDisplay([
      { id: 'p', color: '#ff9500', kind: 'pointer', at: { x: 100, y: 100 } },
      ...shapes,
    ], [left, right]);
    expect([...split.keys()]).toEqual([1, 2]);
    expect(split.get(1)!.shapes.map((s) => s.id)).toEqual(['p']);
    expect(split.get(2)!.shapes.map((s) => s.id)).toEqual(['a', 'b', 'c']);
    expect(split.get(2)!.shapes[0]).toMatchObject({ at: { x: 60, y: 300 } });
  });

  it('puts a point between or beyond displays on the nearest one', () => {
    const left = { id: 1, x: 0, y: 0, width: 1440, height: 900 };
    const below = { id: 2, x: 0, y: 900, width: 1440, height: 900 };
    expect(displayOf({ x: 50, y: 1000 }, [left, below])?.id).toBe(2);
    expect(displayOf({ x: -40, y: 10 }, [left, below])?.id).toBe(1);
    expect(displayOf({ x: 1, y: 1 }, [])).toBeNull();
  });
});
