/** The card the user sees after `compare_to_design`. Display only: it names stored pictures and regions; it can do nothing. */
import type { DiffRegion } from './designCompare.js';

import { DESIGN_COMPARE_CARD_TYPE } from '../cards/chatCards.js';

export const DESIGN_COMPARE_CARD = DESIGN_COMPARE_CARD_TYPE;
export const COMPARE_ID = /^[a-f0-9]{16}$/;

export interface DesignCompareCard {
  id: string;
  screen: string;
  url: string;
  width: number;
  height: number;
  differing: number;
  regions: DiffRegion[];
  moreRegions: number;
}

const int = (value: unknown, max: number): number | null => (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max ? value : null);
const color = (value: unknown): string | null => (typeof value === 'string' && /^#[0-9a-f]{6}$/.test(value) ? value : null);

/** Recomputes what the card shows from untrusted data; null when it is not a valid card. */
export function parseDesignCompareCard(raw: unknown): DesignCompareCard | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const width = int(row.width, 10_000), height = int(row.height, 10_000);
  const differing = typeof row.differing === 'number' && row.differing >= 0 && row.differing <= 1 ? row.differing : null;
  const moreRegions = int(row.moreRegions, 100_000);
  if (typeof row.id !== 'string' || !COMPARE_ID.test(row.id) || !width || !height || differing === null || moreRegions === null || !Array.isArray(row.regions)) return null;
  const regions: DiffRegion[] = [];
  for (const entry of row.regions.slice(0, 20)) {
    const r = entry as Record<string, unknown>;
    const x = int(r?.x, 10_000), y = int(r?.y, 10_000), w = int(r?.width, 10_000), h = int(r?.height, 10_000);
    const designColor = color(r?.designColor), buildColor = color(r?.buildColor);
    if (x === null || y === null || !w || !h || !designColor || !buildColor || typeof r.delta !== 'number' || r.delta < 0 || r.delta > 255) return null;
    regions.push({ x, y, width: w, height: h, designColor, buildColor, delta: r.delta });
  }
  return {
    id: row.id,
    screen: typeof row.screen === 'string' ? row.screen.slice(0, 120) : '',
    url: typeof row.url === 'string' ? row.url.slice(0, 300) : '',
    width, height, differing, regions, moreRegions,
  };
}
