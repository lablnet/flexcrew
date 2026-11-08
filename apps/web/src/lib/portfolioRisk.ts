export interface Candle { date: string; close: number }
export interface RiskInput { symbol: string; weightValue: number; candles: readonly Candle[] }

export interface PortfolioRisk {
  /** Trading days both the portfolio and every included holding have prices for. */
  days: number;
  /** Annualised standard deviation of daily returns, in percent. */
  volatilityPct: number;
  /** Largest fall from a peak of the portfolio over the period, in percent (a positive number). */
  maxDrawdownPct: number;
  /** One-day loss that was exceeded on 5% of days, in percent (a positive number). */
  var95Pct: number;
  perHolding: Array<{ symbol: string; volatilityPct: number }>;
  /** Holdings left out because they had too little price history. */
  excluded: string[];
}

const MIN_DAYS = 20;

const stdev = (values: readonly number[]): number => {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / (values.length - 1));
};

/**
 * Replays today's holdings (constant weights) over the days all of them have prices for.
 * Returns null when no holding has enough history to say anything.
 */
export function portfolioRisk(inputs: readonly RiskInput[]): PortfolioRisk | null {
  const usable = inputs.filter((i) => i.weightValue > 0 && i.candles.length > MIN_DAYS);
  const excluded = inputs.filter((i) => !usable.includes(i)).map((i) => i.symbol);
  if (!usable.length) return null;

  const dateSets = usable.map((i) => new Set(i.candles.map((c) => c.date)));
  const dates = [...dateSets[0]!].filter((d) => dateSets.every((s) => s.has(d))).sort();
  if (dates.length <= MIN_DAYS) return null;

  const total = usable.reduce((sum, i) => sum + i.weightValue, 0);
  const series = usable.map((i) => {
    const closes = new Map(i.candles.map((c) => [c.date, c.close]));
    const returns = dates.slice(1).map((d, k) => closes.get(d)! / closes.get(dates[k]!)! - 1);
    return { symbol: i.symbol, weight: i.weightValue / total, returns };
  });
  const daily = dates.slice(1).map((_, k) => series.reduce((sum, s) => sum + s.weight * s.returns[k]!, 0));

  let level = 1; let peak = 1; let worst = 0;
  for (const r of daily) { level *= 1 + r; peak = Math.max(peak, level); worst = Math.max(worst, 1 - level / peak); }
  const sorted = [...daily].sort((a, b) => a - b);
  const var95 = -(sorted[Math.floor(sorted.length * 0.05)] ?? 0);

  return {
    days: dates.length,
    volatilityPct: stdev(daily) * Math.sqrt(252) * 100,
    maxDrawdownPct: worst * 100,
    var95Pct: Math.max(0, var95) * 100,
    perHolding: series.map((s) => ({ symbol: s.symbol, volatilityPct: stdev(s.returns) * Math.sqrt(252) * 100 })),
    excluded,
  };
}
