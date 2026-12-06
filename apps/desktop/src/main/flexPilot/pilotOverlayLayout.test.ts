import { describe, expect, it } from 'vitest';
import type { OverlayShape } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';
import { shapeAnchor, shapesOnDisplay } from './pilotOverlayLayout.js';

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
    const onSecond = shapesOnDisplay(shapes, { x: 1440, y: 0, width: 1920, height: 1080 });
    expect(onSecond[0]).toMatchObject({ at: { x: 60, y: 300 }, w: 40 });
    expect(onSecond[1]).toMatchObject({ from: { x: 10, y: 250 }, to: { x: 60, y: 300 } });
    expect(onSecond[2]).toMatchObject({ points: [{ x: 0, y: 200 }, { x: 20, y: 210 }] });
    // The scene itself is not changed.
    expect(shapes[0]).toMatchObject({ at: { x: 1500, y: 300 } });
  });
});
