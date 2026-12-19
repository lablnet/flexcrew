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

/** A usable page zoom: the bar follows the zoom the user chose, within sane limits. */
function usableZoom(zoom: number): number {
  return Number.isFinite(zoom) && zoom > 0 ? clamp(zoom, 0.5, 3) : 1;
}

/**
 * The bar's height in screen points for content `contentHeight` CSS pixels tall at page `zoom`,
 * inside the limits (which grow with the zoom) and the work area.
 */
export function barHeight(contentHeight: number, workArea: Rect, zoom = 1): number {
  const scale = usableZoom(zoom);
  const fits = Math.max(BAR_SIZE.minHeight, workArea.height - 2 * GAP);
  const wanted = Number.isFinite(contentHeight) ? contentHeight * scale : BAR_SIZE.minHeight;
  return Math.round(clamp(wanted, BAR_SIZE.minHeight, Math.min(BAR_SIZE.maxHeight * scale, fits)));
}

/**
 * The bar's bounds on `workArea`, hanging from `anchor` (the icon) when there is one. Its content
 * is `contentHeight` CSS pixels tall at page `zoom`: a zoomed page (the zoom is shared with the
 * app window) gets a window that much wider and taller, so nothing is cut off or squeezed.
 */
export function barBounds(workArea: Rect, contentHeight: number, anchor: Rect | null = null, zoom = 1): Rect {
  const width = Math.round(Math.min(BAR_SIZE.width * usableZoom(zoom), workArea.width - 2 * GAP));
  const height = barHeight(contentHeight, workArea, zoom);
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
