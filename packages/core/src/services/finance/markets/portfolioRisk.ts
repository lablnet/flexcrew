import type { FinanceHolding } from '../../../types/finance.js';
import type { FxRate, PortfolioRisk, PriceHistory } from '../../../types/financeMarkets.js';
import { HOLDING_QUANTITY_LIMITS } from '../validation.js';
import { convertMinorUnits, multiplyDecimals, parseDecimal, toMinorUnits } from './decimal.js';
import { MarketDataError } from './errors.js';
import type { Lookup } from './portfolio.js';
import { percentOf } from './portfolio.js';
import { closesOf, dailyReturns, round2, seriesStats } from './risk.js';

export interface PortfolioRiskInputs {
  holdings: FinanceHolding[];
  baseCurrency: string;
  histories: Record<string, Lookup<PriceHistory>>;
  /** Latest rate from each holding currency into baseCurrency. */
  rates: Record<string, Lookup<FxRate>>;
  priceProvider: string | null;
  fxProvider: string;
}

const PRICE_LIMITS = { maxScale: 10, maxIntegerDigits: 15 } as const;
const RATE_LIMITS = { maxScale: 10, maxIntegerDigits: 15 } as const;

interface Included {
  holding: FinanceHolding;
  byDate: Map<string, { close: string; value: number }>;
  /** The provider reported no currency for this history (Alpha Vantage). */
  currencyUnknown: boolean;
}

/** Below this share of the longest history, the shortened period is worth pointing out. */
const SHORT_PERIOD_SHARE = 0.8;

/**
 * Risk and value over time for today's holdings, replayed over their shared price history.
 * Each day's value is today's quantity × that day's close, converted at today's rate, in exact
 * minor units; return, volatility, drawdown and correlation are statistics of those values.
 * Holdings without usable history are listed in `excluded`, never treated as zero.
 */
export function computePortfolioRisk(inputs: PortfolioRiskInputs): PortfolioRisk {
  const excluded: PortfolioRisk['excluded'] = [];
  const included: Included[] = [];
  for (const holding of inputs.holdings) {
    const reason = exclusionReason(holding, inputs);
    if (reason) {
      excluded.push({ symbol: holding.symbol, reason });
      continue;
    }
    const history = (inputs.histories[holding.symbol] as { value: PriceHistory }).value;
    const rate = holding.currency === inputs.baseCurrency ? null : parseDecimal((inputs.rates[holding.currency] as { value: FxRate }).value.rate, RATE_LIMITS);
    const quantity = parseDecimal(holding.quantity, HOLDING_QUANTITY_LIMITS);
    try {
      closesOf(history);
      const byDate = new Map(history.bars.map((bar) => {
        const local = toMinorUnits(multiplyDecimals(quantity, parseDecimal(bar.close, PRICE_LIMITS)));
        return [bar.date, { close: bar.close, value: rate ? convertMinorUnits(local, rate) : local }];
      }));
      included.push({ holding, byDate, currencyUnknown: !history.currency });
    } catch (error) {
      excluded.push({ symbol: holding.symbol, reason: (error as Error).message });
    }
  }
  if (!included.length) throw new MarketDataError('not_found', 'No holding has price history to measure. Check the reasons for each holding.');

  // Only days every included holding traded on, so a missing day never looks like a fall to zero.
  const dates = [...included[0].byDate.keys()].filter((date) => included.every((entry) => entry.byDate.has(date))).sort();
  if (dates.length < 2) throw new MarketDataError('not_found', 'The holdings do not share enough trading days to measure the portfolio.');

  const valueHistory = dates.map((date) => ({ date, value: checkedTotal(included.map((entry) => entry.byDate.get(date)!.value)) }));
  const values = valueHistory.map((point) => point.value);
  if (values.some((value) => value <= 0)) throw new MarketDataError('invalid_response', 'The portfolio value history contains a day with no value.');
  const latest = valueHistory.at(-1)!.value;

  const series = included.map((entry) => dates.map((date) => Number(entry.byDate.get(date)!.close)));
  const returns = series.map(dailyReturns);
  const notes = [
    'This replays the holdings you have today over past prices. It is not your actual past performance, and it does not predict future returns.',
  ];
  if (included.some((entry) => entry.holding.currency !== inputs.baseCurrency)) notes.push('Holdings in other currencies use the latest exchange rate for every day, so currency movements are not included.');
  if (excluded.length) notes.push('Holdings that could not be measured are left out of every figure.');
  const shortest = included.reduce((least, entry) => (entry.byDate.size < least.byDate.size ? entry : least));
  const longest = Math.max(...included.map((entry) => entry.byDate.size));
  if (dates.length < longest * SHORT_PERIOD_SHARE) {
    notes.push(`Measured over ${dates.length} trading days, the days every holding has a price for. ${shortest.holding.symbol} has the shortest price history (${shortest.byDate.size} days).`);
  }
  if (included.some((entry) => entry.currencyUnknown)) notes.push(`${inputs.priceProvider ?? 'The price provider'} does not report a currency, so prices are taken to be in each holding's currency.`);

  return {
    baseCurrency: inputs.baseCurrency,
    from: dates[0],
    to: dates.at(-1)!,
    observations: dates.length,
    ...seriesStats(values, dates),
    holdings: included.map((entry, index) => {
      const stats = seriesStats(series[index], dates);
      return {
        symbol: entry.holding.symbol,
        weightPercent: percentOf(entry.byDate.get(dates.at(-1)!)!.value, latest),
        periodReturnPercent: stats.periodReturnPercent,
        annualizedVolatilityPercent: stats.annualizedVolatilityPercent,
      };
    }),
    excluded,
    correlations: {
      symbols: included.map((entry) => entry.holding.symbol),
      matrix: returns.map((left, row) => returns.map((right, column) => (row === column ? 1 : correlation(left, right)))),
    },
    valueHistory,
    priceProvider: inputs.priceProvider,
    fxProvider: inputs.fxProvider,
    notes,
  };
}

function exclusionReason(holding: FinanceHolding, inputs: PortfolioRiskInputs): string | null {
  const history = inputs.histories[holding.symbol];
  if (!history) return 'No price history was requested.';
  if ('error' in history) return history.error;
  if (history.value.currency && history.value.currency !== holding.currency) {
    return `The provider prices ${holding.symbol} in ${history.value.currency}, but the holding is in ${holding.currency}.`;
  }
  if (holding.currency === inputs.baseCurrency) return null;
  const rate = inputs.rates[holding.currency];
  if (!rate) return `No ${holding.currency} to ${inputs.baseCurrency} exchange rate.`;
  return 'error' in rate ? `No ${holding.currency} to ${inputs.baseCurrency} exchange rate: ${rate.error}` : null;
}

/** Pearson correlation of two equal-length return series, rounded; null when either never moves. */
export function correlation(left: number[], right: number[]): number | null {
  if (left.length < 2 || left.length !== right.length) return null;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const meanLeft = mean(left);
  const meanRight = mean(right);
  let covariance = 0;
  let varianceLeft = 0;
  let varianceRight = 0;
  for (let index = 0; index < left.length; index++) {
    const a = left[index] - meanLeft;
    const b = right[index] - meanRight;
    covariance += a * b;
    varianceLeft += a * a;
    varianceRight += b * b;
  }
  if (!varianceLeft || !varianceRight) return null;
  return round2(covariance / Math.sqrt(varianceLeft * varianceRight));
}

function checkedTotal(values: number[]): number {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!Number.isSafeInteger(total)) throw new MarketDataError('invalid_input', 'The portfolio value is too large to calculate exactly.');
  return total;
}
