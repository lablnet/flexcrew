/**
 * Where the overlay window goes and where each shape sits in it. Pure: shapes arrive in screen
 * points; the window covers one display, so shapes become relative to that display's origin.
 */

import type { OverlayShape, ScreenPoint } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';

export { shapeAnchor } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';

export interface DisplayArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

function local(p: ScreenPoint, origin: DisplayArea): ScreenPoint {
  return { x: p.x - origin.x, y: p.y - origin.y };
}

/** The shapes in the window's own coordinates (the display's top-left is 0,0). */
export function shapesOnDisplay(shapes: readonly OverlayShape[], display: DisplayArea): OverlayShape[] {
  return shapes.map((shape) => {
    switch (shape.kind) {
      case 'line':
      case 'arrow':
        return { ...shape, from: local(shape.from, display), to: local(shape.to, display) };
      case 'stroke':
        return { ...shape, points: shape.points.map((p) => local(p, display)) };
      default:
        return { ...shape, at: local(shape.at, display) };
    }
  });
}
