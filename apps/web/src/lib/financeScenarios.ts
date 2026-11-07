export interface PositionValue { symbol: string; currency: string; valueBase: number }

export interface ScenarioResult { before: number; after: number; change: number; changePct: number }

/** Applies a percentage move to every position, optionally only the ones in one currency or one symbol. */
export function applyShock(positions: readonly PositionValue[], percent: number, filter?: { currency?: string; symbol?: string }): ScenarioResult {
  const before = positions.reduce((sum, p) => sum + p.valueBase, 0);
  const after = positions.reduce((sum, p) => {
    const hit = (!filter?.currency || p.currency === filter.currency) && (!filter?.symbol || p.symbol === filter.symbol);
    return sum + (hit ? p.valueBase * (1 + percent / 100) : p.valueBase);
  }, 0);
  return { before, after, change: after - before, changePct: before > 0 ? ((after - before) / before) * 100 : 0 };
}

export interface Concentration {
  /** Share of the portfolio held in the largest position, in percent. */
  topWeight: number;
  topSymbol: string | null;
  /** Herfindahl index from 0 to 10,000 (10,000 = a single position). Above 2,500 is usually called concentrated. */
  hhi: number;
  level: 'diversified' | 'moderate' | 'concentrated';
  /** Percent of value per currency, largest first. */
  byCurrency: Array<{ currency: string; weight: number }>;
}

export function concentration(positions: readonly PositionValue[]): Concentration {
  const total = positions.reduce((sum, p) => sum + Math.max(0, p.valueBase), 0);
  if (total <= 0) return { topWeight: 0, topSymbol: null, hhi: 0, level: 'diversified', byCurrency: [] };
  const weights = positions.map((p) => ({ symbol: p.symbol, weight: (Math.max(0, p.valueBase) / total) * 100 }));
  const top = weights.reduce((a, b) => (b.weight > a.weight ? b : a));
  const hhi = weights.reduce((sum, w) => sum + w.weight ** 2, 0);
  const currencies = new Map<string, number>();
  for (const p of positions) currencies.set(p.currency, (currencies.get(p.currency) ?? 0) + (Math.max(0, p.valueBase) / total) * 100);
  return {
    topWeight: top.weight, topSymbol: top.symbol, hhi,
    level: hhi >= 2500 ? 'concentrated' : hhi >= 1500 ? 'moderate' : 'diversified',
    byCurrency: [...currencies].map(([currency, weight]) => ({ currency, weight })).sort((a, b) => b.weight - a.weight),
  };
}
