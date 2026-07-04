export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

const EDGE_MARGIN = 16;

/**
 * Clamp the floating Crew window position so it always remains visible on at least one active display
 * (even after disconnecting an external monitor). Pure so it can be unit-tested without Electron.
 */
export function clampCrewPosition(
  pos: Point,
  windowSize: { width: number; height: number },
  workAreas: Rect[]
): Point {
  if (workAreas.length === 0) {
    return { x: Math.max(0, Math.round(pos.x)), y: Math.max(0, Math.round(pos.y)) };
  }

  const centerX = pos.x + windowSize.width / 2;
  const centerY = pos.y + windowSize.height / 2;

  // Pick the display whose workArea contains the window center, or the nearest display.
  let bestArea = workAreas[0]!;
  let bestDist = Infinity;
  for (const area of workAreas) {
    const cx = Math.max(area.x, Math.min(centerX, area.x + area.width));
    const cy = Math.max(area.y, Math.min(centerY, area.y + area.height));
    const dist = Math.hypot(centerX - cx, centerY - cy);
    if (dist < bestDist) {
      bestDist = dist;
      bestArea = area;
    }
  }

  const minX = bestArea.x;
  const maxX = Math.max(bestArea.x, bestArea.x + bestArea.width - windowSize.width);
  const minY = bestArea.y;
  const maxY = Math.max(bestArea.y, bestArea.y + bestArea.height - windowSize.height);

  return {
    x: Math.round(Math.max(minX, Math.min(pos.x, maxX))),
    y: Math.round(Math.max(minY, Math.min(pos.y, maxY))),
  };
}

/** Default resting position in the bottom-right corner of the primary display work area. */
export function defaultCrewPosition(
  primaryWorkArea: Rect,
  windowSize: { width: number; height: number }
): Point {
  return {
    x: Math.round(primaryWorkArea.x + primaryWorkArea.width - windowSize.width - EDGE_MARGIN),
    y: Math.round(primaryWorkArea.y + primaryWorkArea.height - windowSize.height - EDGE_MARGIN),
  };
}

/**
 * Magnetically snap a dragged Crew window to the nearest screen workArea edge when within `threshold` px.
 * Always returns a clamped position inside an active display.
 */
export function snapCrewToEdges(
  pos: Point,
  windowSize: { width: number; height: number },
  workAreas: Rect[],
  threshold = 24
): Point {
  const clamped = clampCrewPosition(pos, windowSize, workAreas);
  if (workAreas.length === 0) return clamped;

  const centerX = clamped.x + windowSize.width / 2;
  const centerY = clamped.y + windowSize.height / 2;
  const area =
    workAreas.find(
      (a) =>
        centerX >= a.x &&
        centerX <= a.x + a.width &&
        centerY >= a.y &&
        centerY <= a.y + a.height
    ) ?? workAreas[0]!;

  let x = clamped.x;
  let y = clamped.y;

  const leftEdge = area.x + EDGE_MARGIN;
  const rightEdge = area.x + area.width - windowSize.width - EDGE_MARGIN;
  const topEdge = area.y + EDGE_MARGIN;
  const bottomEdge = area.y + area.height - windowSize.height - EDGE_MARGIN;

  if (Math.abs(x - leftEdge) <= threshold || x < leftEdge) x = leftEdge;
  else if (Math.abs(x - rightEdge) <= threshold || x > rightEdge) x = rightEdge;

  if (Math.abs(y - topEdge) <= threshold || y < topEdge) y = topEdge;
  else if (Math.abs(y - bottomEdge) <= threshold || y > bottomEdge) y = bottomEdge;

  return clampCrewPosition({ x, y }, windowSize, workAreas);
}
