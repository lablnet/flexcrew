import type { PriceHistory, RiskMetrics } from '../../../types/financeMarkets.js';
import { decimalToNumber, parseDecimal } from './decimal.js';
import { MarketDataError } from './errors.js';

/** Trading days per year, the usual convention for annualizing daily volatility. */
const TRADING_DAYS = 252;
/** Fewer returns than this give a volatility figure too noisy to show. */
export const MIN_RETURNS_FOR_VOLATILITY = 20;

export const round2 = (value: number) => Math.round(value * 100) / 100;

/** Return, volatility and largest fall of one positive series, shared by holding and portfolio risk. */
export interface SeriesStats {
  periodReturnPercent: number;
  annualizedVolatilityPercent: number | null;
  maxDrawdownPercent: number;
  drawdownPeak: string | null;
  drawdownTrough: string | null;
}

/** Day-to-day relative changes of a positive series. */
export function dailyReturns(values: number[]): number[] {
  return values.slice(1).map((value, index) => value / values[index] - 1);
}

/** Sample standard deviation of daily returns, annualized; null with too few returns. */
export function annualizedVolatility(returns: number[]): number | null {
  if (returns.length < MIN_RETURNS_FOR_VOLATILITY) return null;
  const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
  return round2(Math.sqrt(variance) * Math.sqrt(TRADING_DAYS) * 100);
}

/**
 * Statistics of a positive daily series (closing prices or portfolio values) with its dates.
 * Floating point is fine here: these are ratios describing the past, not money.
 */
export function seriesStats(values: number[], dates: string[]): SeriesStats {
  let peakIndex = 0;
  let drawdown = 0;
  let drawdownPeak: string | null = null;
  let drawdownTrough: string | null = null;
  values.forEach((value, index) => {
    if (value > values[peakIndex]) peakIndex = index;
    const fall = 1 - value / values[peakIndex];
    if (fall > drawdown) {
      drawdown = fall;
      drawdownPeak = dates[peakIndex];
      drawdownTrough = dates[index];
    }
  });
  return {
    periodReturnPercent: round2((values.at(-1)! / values[0] - 1) * 100),
    annualizedVolatilityPercent: annualizedVolatility(dailyReturns(values)),
    maxDrawdownPercent: round2(drawdown * 100),
    drawdownPeak,
    drawdownTrough,
  };
}

/** Closing prices of a history as numbers; throws a MarketDataError for any non-positive price. */
export function closesOf(history: PriceHistory): number[] {
  try {
    // Zero is rejected here, so returns never divide by zero.
    return history.bars.map((bar) => decimalToNumber(parseDecimal(bar.close, { maxScale: 10 })));
  } catch {
    throw new MarketDataError('invalid_response', `The price history for ${history.symbol} contains a price that is not a positive number.`);
  }
}

/**
 * Historical return, volatility and drawdown from daily closes. These are descriptive
 * statistics of past prices and are not a forecast.
 */
export function computeRiskMetrics(history: PriceHistory): RiskMetrics {
  const bars = history.bars;
  if (bars.length < 2) throw new MarketDataError('not_found', `Need at least two daily prices for ${history.symbol}.`);
  const stats = seriesStats(closesOf(history), bars.map((bar) => bar.date));
  const notes = ['Based on daily closing prices. Past movements do not predict future returns.'];
  if (stats.annualizedVolatilityPercent === null) notes.push(`Volatility needs at least ${MIN_RETURNS_FOR_VOLATILITY + 1} daily prices; only ${bars.length} were available.`);
  return {
    symbol: history.symbol,
    currency: history.currency,
    provider: history.provider,
    fetchedAt: history.fetchedAt,
    from: bars[0].date,
    to: bars.at(-1)!.date,
    observations: bars.length,
    ...stats,
    notes,
  };
}
