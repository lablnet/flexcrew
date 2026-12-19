/**
 * Where the overlay windows go and where each shape sits in them. Pure: shapes arrive in screen
 * points; there is one window per display that has shapes, and each shape is drawn, relative to
 * that display's origin, in the window of the display its anchor is on.
 */

import { shapeAnchor, type OverlayShape, type ScreenPoint } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';

export { shapeAnchor } from '@flexcrew/core/services/flexPilot/desktop/overlayScene.js';

export interface DisplayArea {
  id: number;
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

/** The display a point is on, or the nearest one (a point between displays still belongs somewhere). */
export function displayOf(point: ScreenPoint, displays: readonly DisplayArea[]): DisplayArea | null {
  // Displays share their edges: a point on an edge belongs to the display it starts.
  const inside = displays.find((d) => point.x >= d.x && point.x < d.x + d.width && point.y >= d.y && point.y < d.y + d.height);
  if (inside) return inside;
  let best: DisplayArea | null = null;
  let bestDistance = Infinity;
  for (const d of displays) {
    const dx = Math.max(d.x - point.x, 0, point.x - (d.x + d.width));
    const dy = Math.max(d.y - point.y, 0, point.y - (d.y + d.height));
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      best = d;
      bestDistance = distance;
    }
  }
  return best;
}

/** The scene split by display, each part in its display's own coordinates. */
export function scenesByDisplay(shapes: readonly OverlayShape[], displays: readonly DisplayArea[]): Map<number, { display: DisplayArea; shapes: OverlayShape[] }> {
  const out = new Map<number, { display: DisplayArea; shapes: OverlayShape[] }>();
  for (const shape of shapes) {
    const display = displayOf(shapeAnchor(shape), displays);
    if (!display) continue;
    const entry = out.get(display.id) ?? { display, shapes: [] };
    entry.shapes.push(...shapesOnDisplay([shape], display));
    out.set(display.id, entry);
  }
  return out;
}
