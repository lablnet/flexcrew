import type { PriceHistory, RiskMetrics } from '../../../types/financeMarkets.js';
import { decimalToNumber, parseDecimal } from './decimal.js';
import { MarketDataError } from './errors.js';

/** Trading days per year, the usual convention for annualizing daily volatility. */
const TRADING_DAYS = 252;
/** Fewer returns than this give a volatility figure too noisy to show. */
const MIN_RETURNS_FOR_VOLATILITY = 20;

const round2 = (value: number) => Math.round(value * 100) / 100;

/**
 * Historical return, volatility and drawdown from daily closes. These are descriptive
 * statistics of past prices, computed with floating point (they are ratios, not money),
 * and are not a forecast.
 */
export function computeRiskMetrics(history: PriceHistory): RiskMetrics {
  const bars = history.bars;
  if (bars.length < 2) throw new MarketDataError('not_found', `Need at least two daily prices for ${history.symbol}.`);
  let closes: number[];
  try {
    // Zero is rejected here, so the returns below never divide by zero.
    closes = bars.map((bar) => decimalToNumber(parseDecimal(bar.close, { maxScale: 10 })));
  } catch {
    throw new MarketDataError('invalid_response', `The price history for ${history.symbol} contains a price that is not a positive number.`);
  }
  const returns = closes.slice(1).map((close, index) => close / closes[index] - 1);

  let volatility: number | null = null;
  if (returns.length >= MIN_RETURNS_FOR_VOLATILITY) {
    const mean = returns.reduce((sum, value) => sum + value, 0) / returns.length;
    const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (returns.length - 1);
    volatility = round2(Math.sqrt(variance) * Math.sqrt(TRADING_DAYS) * 100);
  }

  let peakIndex = 0;
  let drawdown = 0;
  let drawdownPeak: string | null = null;
  let drawdownTrough: string | null = null;
  closes.forEach((close, index) => {
    if (close > closes[peakIndex]) peakIndex = index;
    const fall = 1 - close / closes[peakIndex];
    if (fall > drawdown) {
      drawdown = fall;
      drawdownPeak = bars[peakIndex].date;
      drawdownTrough = bars[index].date;
    }
  });

  const notes = ['Based on daily closing prices. Past movements do not predict future returns.'];
  if (volatility === null) notes.push(`Volatility needs at least ${MIN_RETURNS_FOR_VOLATILITY + 1} daily prices; only ${bars.length} were available.`);
  return {
    symbol: history.symbol,
    currency: history.currency,
    provider: history.provider,
    fetchedAt: history.fetchedAt,
    from: bars[0].date,
    to: bars.at(-1)!.date,
    observations: bars.length,
    periodReturnPercent: round2((closes.at(-1)! / closes[0] - 1) * 100),
    annualizedVolatilityPercent: volatility,
    maxDrawdownPercent: round2(drawdown * 100),
    drawdownPeak,
    drawdownTrough,
    notes,
  };
}
