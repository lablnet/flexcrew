import type { DesignCompareCard } from '@flexcrew/core/services/design/compareCard.js';

/** Where a differing region sits over the picture, as percentages of its width and height (for an overlay box). */
export function regionBox(region: DesignCompareCard['regions'][number], size: { width: number; height: number }): { left: string; top: string; width: string; height: string } {
  const percent = (value: number, whole: number) => `${whole > 0 ? (value / whole) * 100 : 0}%`;
  return { left: percent(region.x, size.width), top: percent(region.y, size.height), width: percent(region.width, size.width), height: percent(region.height, size.height) };
}

/** How much of the picture differs, as a percentage with one decimal. */
export function differingPercent(differing: number): number {
  return Math.round(differing * 1000) / 10;
}
