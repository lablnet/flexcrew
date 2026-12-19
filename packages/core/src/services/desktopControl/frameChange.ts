/**
 * Cheap screen-change detection: a dense luma sample grid per screenshot (256 x 160, one point
 * every ~5 px of a 1280 px picture, dense enough to see a few typed characters), and the region
 * where two grids differ. Pure; the host turns a screenshot into pixels.
 */

export const CHANGE_GRID = { cols: 256, rows: 160 } as const;
/** A sample point counts as changed when its brightness moves by more than this (0 to 255). */
export const CHANGE_THRESHOLD = 6;

/** A region of the picture, in its pixels. */
export interface ChangedRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LumaGrid {
  readonly cols: number;
  readonly rows: number;
  readonly luma: Uint8Array;
}

/**
 * The luma grid of a 32-bit picture, sampled at cell centres. `order` says where red and blue
 * are (Electron's bitmaps are BGRA on macOS and Windows).
 */
export function lumaGrid(pixels: Uint8Array, width: number, height: number, order: 'bgra' | 'rgba' = 'bgra', grid = CHANGE_GRID): LumaGrid {
  const { cols, rows } = grid;
  const luma = new Uint8Array(cols * rows);
  if (width <= 0 || height <= 0 || pixels.length < width * height * 4) return { cols, rows, luma };
  const [r, b] = order === 'bgra' ? [2, 0] : [0, 2];
  const xs = Array.from({ length: cols }, (_, c) => Math.min(width - 1, Math.floor((c * width + width / 2) / cols)) * 4);
  for (let row = 0; row < rows; row++) {
    const base = Math.min(height - 1, Math.floor((row * height + height / 2) / rows)) * width * 4;
    for (let c = 0; c < cols; c++) {
      const o = base + xs[c];
      luma[row * cols + c] = (pixels[o + b] * 29 + pixels[o + 1] * 150 + pixels[o + r] * 77) >> 8;
    }
  }
  return { cols, rows, luma };
}

/**
 * Where `next` differs from `previous`, in a `width` x `height` picture; null when nothing moved.
 * A first grid (no previous, or another shape) counts as all changed.
 */
export function changedRegion(previous: LumaGrid | null, next: LumaGrid, width: number, height: number, threshold = CHANGE_THRESHOLD): ChangedRegion | null {
  if (!previous || previous.cols !== next.cols || previous.rows !== next.rows) return { x: 0, y: 0, w: width, h: height };
  let minC = Infinity, minR = Infinity, maxC = -1, maxR = -1;
  for (let i = 0; i < next.luma.length; i++) {
    if (Math.abs(next.luma[i] - previous.luma[i]) <= threshold) continue;
    const row = Math.floor(i / next.cols), c = i % next.cols;
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
    if (row < minR) minR = row;
    if (row > maxR) maxR = row;
  }
  if (maxC < 0) return null;
  const cw = width / next.cols, rh = height / next.rows;
  const x = Math.floor(minC * cw), y = Math.floor(minR * rh);
  return { x, y, w: Math.floor((maxC + 1) * cw) - x, h: Math.floor((maxR + 1) * rh) - y };
}
