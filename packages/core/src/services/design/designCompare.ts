/**
 * Compares a rendered design with the running build, pixel by pixel, and reports WHERE they differ.
 * It is deterministic and never says pass or fail: fonts, anti-aliasing and live data always add
 * noise, so the regions are evidence for the agent (and the user) to judge, not a verdict.
 *
 * Images are plain RGBA rasters (`width * height * 4` bytes), so this file has no image library;
 * hosts decode and resize before calling.
 */

export interface Raster {
  width: number;
  height: number;
  /** RGBA, row by row. */
  data: Uint8Array | Uint8ClampedArray | Buffer;
}

export interface DiffRegion {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Average colour of the region in the design and in the build, `#rrggbb`. */
  designColor: string;
  buildColor: string;
  /** Mean absolute difference per colour channel in the region, 0 to 255. */
  delta: number;
}

export interface Comparison {
  width: number;
  height: number;
  /** Share of the picture that lies in a differing cell, 0 to 1. */
  differing: number;
  regions: DiffRegion[];
  /** More regions than are listed. */
  moreRegions: number;
}

export const COMPARE_LIMITS = { cell: 16, threshold: 24, maxRegions: 12, maxPixels: 16_000_000 } as const;

const hex = (value: number) => Math.round(value).toString(16).padStart(2, '0');

function validRaster(raster: Raster): boolean {
  return Number.isInteger(raster.width) && Number.isInteger(raster.height) && raster.width > 0 && raster.height > 0
    && raster.width * raster.height <= COMPARE_LIMITS.maxPixels && raster.data.length === raster.width * raster.height * 4;
}

/** Throws when the two images are not the same size: the host must render both at one viewport. */
export function compareRasters(design: Raster, build: Raster, options: { cell?: number; threshold?: number; maxRegions?: number } = {}): Comparison {
  if (!validRaster(design) || !validRaster(build)) throw new Error('The images are not valid rasters.');
  if (design.width !== build.width || design.height !== build.height) throw new Error('The images must have the same size.');
  const { width, height } = design;
  const cell = Math.max(4, options.cell ?? COMPARE_LIMITS.cell);
  const threshold = options.threshold ?? COMPARE_LIMITS.threshold;
  const columns = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const deltas = new Float64Array(columns * rows);
  const sums = new Float64Array(columns * rows * 6);
  const counts = new Uint32Array(columns * rows);

  for (let y = 0; y < height; y++) {
    const rowBase = y * width * 4;
    const cellRow = Math.floor(y / cell) * columns;
    for (let x = 0; x < width; x++) {
      const index = rowBase + x * 4;
      const c = cellRow + Math.floor(x / cell);
      const dr = design.data[index]!, dg = design.data[index + 1]!, db = design.data[index + 2]!;
      const br = build.data[index]!, bg = build.data[index + 1]!, bb = build.data[index + 2]!;
      deltas[c]! += (Math.abs(dr - br) + Math.abs(dg - bg) + Math.abs(db - bb)) / 3;
      sums[c * 6]! += dr; sums[c * 6 + 1]! += dg; sums[c * 6 + 2]! += db;
      sums[c * 6 + 3]! += br; sums[c * 6 + 4]! += bg; sums[c * 6 + 5]! += bb;
      counts[c]!++;
    }
  }

  const differs = new Uint8Array(columns * rows);
  let differingCells = 0;
  for (let c = 0; c < differs.length; c++) {
    if (counts[c]! > 0 && deltas[c]! / counts[c]! > threshold / 3) { differs[c] = 1; differingCells++; }
  }

  // Neighbouring differing cells form one region (4-connected, iterative so a big picture cannot overflow the stack).
  const seen = new Uint8Array(differs.length);
  const regions: Array<DiffRegion & { area: number }> = [];
  for (let start = 0; start < differs.length; start++) {
    if (!differs[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let minC = columns, maxC = 0, minR = rows, maxR = 0;
    const total = new Float64Array(6);
    let pixels = 0, deltaSum = 0;
    while (stack.length) {
      const c = stack.pop()!;
      const col = c % columns, row = Math.floor(c / columns);
      minC = Math.min(minC, col); maxC = Math.max(maxC, col); minR = Math.min(minR, row); maxR = Math.max(maxR, row);
      for (let k = 0; k < 6; k++) total[k]! += sums[c * 6 + k]!;
      pixels += counts[c]!; deltaSum += deltas[c]!;
      for (const next of [col > 0 ? c - 1 : -1, col < columns - 1 ? c + 1 : -1, row > 0 ? c - columns : -1, row < rows - 1 ? c + columns : -1]) {
        if (next >= 0 && differs[next] && !seen[next]) { seen[next] = 1; stack.push(next); }
      }
    }
    const x = minC * cell, y = minR * cell;
    regions.push({
      x, y, width: Math.min(width, (maxC + 1) * cell) - x, height: Math.min(height, (maxR + 1) * cell) - y,
      designColor: `#${hex(total[0]! / pixels)}${hex(total[1]! / pixels)}${hex(total[2]! / pixels)}`,
      buildColor: `#${hex(total[3]! / pixels)}${hex(total[4]! / pixels)}${hex(total[5]! / pixels)}`,
      delta: Math.round((deltaSum / pixels) * 10) / 10,
      area: pixels,
    });
  }
  regions.sort((a, b) => b.area - a.area || a.y - b.y || a.x - b.x);
  const max = options.maxRegions ?? COMPARE_LIMITS.maxRegions;
  return {
    width, height,
    differing: Math.round((differingCells / Math.max(1, columns * rows)) * 1000) / 1000,
    regions: regions.slice(0, max).map(({ area: _area, ...region }) => region),
    moreRegions: Math.max(0, regions.length - max),
  };
}

/** The comparison as lines for the agent: where the pictures differ and how. */
export function describeComparison(comparison: Comparison): string {
  if (comparison.regions.length === 0) return `The design and the build match at ${comparison.width}×${comparison.height} within the tolerance.`;
  const lines = comparison.regions.map(region =>
    `- ${region.width}×${region.height} at (${region.x}, ${region.y}): design ${region.designColor}, build ${region.buildColor}, difference ${region.delta}/255`);
  return [
    `${Math.round(comparison.differing * 1000) / 10}% of the ${comparison.width}×${comparison.height} picture differs, in ${comparison.regions.length + comparison.moreRegions} region(s), largest first:`,
    ...lines,
    ...(comparison.moreRegions ? [`… and ${comparison.moreRegions} smaller region(s).`] : []),
    'This is a measurement, not a verdict: fonts, anti-aliasing and live data cause small differences. Judge each region against the two images.',
  ].join('\n');
}
