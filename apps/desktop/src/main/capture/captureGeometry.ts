/** Pure rules for screenshot capture: region maths, names and limits. No Electron here. */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

/** Smallest region (in screen points) that counts as a selection rather than a stray click. */
export const MIN_REGION_SIZE = 8;
/** Longest edge of a captured image in pixels; larger captures are scaled down. */
export const MAX_CAPTURE_EDGE = 3840;
/** Sources offered in the picker. */
export const MAX_CAPTURE_SOURCES = 40;
/** How long the region overlay waits for a selection before it closes itself. */
export const REGION_TIMEOUT_MS = 120_000;

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * A region dragged on the overlay, clamped to the display. Returns null for anything that is not a
 * usable rectangle (wrong shape, too small, entirely off the display). The overlay is our own
 * window, but its message is still validated like any other renderer input.
 */
export function normalizeRegion(raw: unknown, display: Size): Rect | null {
  const r = raw as Partial<Rect> | null;
  if (!r || typeof r !== 'object' || !finite(r.x) || !finite(r.y) || !finite(r.width) || !finite(r.height)) return null;
  // A drag may go in any direction: accept negative sizes and normalise them.
  const left = Math.max(0, Math.min(r.x, r.x + r.width));
  const top = Math.max(0, Math.min(r.y, r.y + r.height));
  const right = Math.min(display.width, Math.max(r.x, r.x + r.width));
  const bottom = Math.min(display.height, Math.max(r.y, r.y + r.height));
  const width = Math.round(right - left);
  const height = Math.round(bottom - top);
  if (width < MIN_REGION_SIZE || height < MIN_REGION_SIZE) return null;
  return { x: Math.round(left), y: Math.round(top), width, height };
}

/** The region in image pixels, for an image of `image` size that shows a display of `display` points. */
export function regionInPixels(region: Rect, display: Size, image: Size): Rect {
  const scaleX = image.width / display.width;
  const scaleY = image.height / display.height;
  const x = Math.min(image.width - 1, Math.max(0, Math.floor(region.x * scaleX)));
  const y = Math.min(image.height - 1, Math.max(0, Math.floor(region.y * scaleY)));
  return {
    x,
    y,
    width: Math.max(1, Math.min(image.width - x, Math.ceil(region.width * scaleX))),
    height: Math.max(1, Math.min(image.height - y, Math.ceil(region.height * scaleY))),
  };
}

/** Pixel size to ask the system for when capturing a display, bounded by `MAX_CAPTURE_EDGE`. */
export function captureSizeFor(display: Size, scaleFactor: number): Size {
  const scale = finite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  const width = display.width * scale;
  const height = display.height * scale;
  const shrink = Math.min(1, MAX_CAPTURE_EDGE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * shrink)), height: Math.max(1, Math.round(height * shrink)) };
}

/** File name of a screenshot attachment, e.g. `Screenshot_2026-11-25_at_10.42.07.png` (no spaces: staging would replace them). */
export function screenshotName(now: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `Screenshot_${date}_at_${pad(now.getHours())}.${pad(now.getMinutes())}.${pad(now.getSeconds())}.png`;
}

/** A capture source id as the system reports it (`screen:1:0`, `window:123:0`). */
export function isCaptureSourceId(value: unknown): value is string {
  return typeof value === 'string' && /^(screen|window):[0-9]+:[0-9]+$/.test(value);
}

/**
 * Whether a renderer may ask for a screenshot: only FlexCrew's own application window, from its
 * top-level frame. Remote pages, subframes and the Desktop Crew never may.
 */
export function mayRequestScreenshot(request: { senderIsApplication: boolean; isMainFrame: boolean }): boolean {
  return request.senderIsApplication && request.isMainFrame;
}
