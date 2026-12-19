/**
 * Where the Flex Pilot bar goes. Pure: under (or, for a taskbar at the bottom, above) the menu-bar
 * icon it was opened from, otherwise at the top centre of the display, like a command bar; always
 * inside the display's work area, and never taller than it.
 */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The bar's fixed width and the height limits it may grow between. */
export const BAR_SIZE = { width: 380, minHeight: 120, maxHeight: 640 } as const;

/** Space kept between the bar, its icon and the work area's edges. */
const GAP = 6;
/** How far below the top of the work area a bar that has no icon to hang from sits. */
const TOP_OFFSET = 72;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max));
}

/** The bar's height for content of `contentHeight`, inside the limits and the work area. */
export function barHeight(contentHeight: number, workArea: Rect): number {
  const fits = Math.max(BAR_SIZE.minHeight, workArea.height - 2 * GAP);
  return Math.round(clamp(Number.isFinite(contentHeight) ? contentHeight : BAR_SIZE.minHeight, BAR_SIZE.minHeight, Math.min(BAR_SIZE.maxHeight, fits)));
}

/** The bar's bounds on `workArea`, hanging from `anchor` (the icon) when there is one. */
export function barBounds(workArea: Rect, contentHeight: number, anchor: Rect | null = null): Rect {
  const width = Math.min(BAR_SIZE.width, workArea.width - 2 * GAP);
  const height = barHeight(contentHeight, workArea);
  const left = workArea.x + GAP;
  const right = workArea.x + workArea.width - GAP - width;
  const top = workArea.y + GAP;
  const bottom = workArea.y + workArea.height - GAP - height;
  if (!anchor) {
    return { x: Math.round(workArea.x + (workArea.width - width) / 2), y: Math.round(clamp(workArea.y + TOP_OFFSET, top, bottom)), width, height };
  }
  const x = clamp(anchor.x + anchor.width / 2 - width / 2, left, right);
  // An icon in the lower half is on a bottom taskbar: the bar opens upwards from it.
  const below = anchor.y + anchor.height / 2 < workArea.y + workArea.height / 2;
  const y = below ? anchor.y + anchor.height + GAP : anchor.y - GAP - height;
  return { x: Math.round(x), y: Math.round(clamp(y, top, bottom)), width, height };
}
