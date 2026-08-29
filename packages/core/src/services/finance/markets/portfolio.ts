import type { FinanceHolding } from '../../../types/finance.js';
import type { FxRate, HoldingValuation, MarketQuote, PortfolioValuation } from '../../../types/financeMarkets.js';
import { HOLDING_QUANTITY_LIMITS } from '../validation.js';
import { convertMinorUnits, multiplyDecimals, parseDecimal, toMinorUnits } from './decimal.js';
import { MarketDataError } from './errors.js';

/** A looked-up value, or the reason it is missing. */
export type Lookup<T> = { value: T } | { error: string };

export interface PortfolioInputs {
  holdings: FinanceHolding[];
  baseCurrency: string;
  /** Quote per symbol. */
  quotes: Record<string, Lookup<MarketQuote>>;
  /** Rate from each holding currency into baseCurrency (base currency itself needs none). */
  rates: Record<string, Lookup<FxRate>>;
  priceProvider: string | null;
  fxProvider: string;
  valuedAt: string;
}

const PRICE_LIMITS = { maxScale: 10, maxIntegerDigits: 15 } as const;
const RATE_LIMITS = { maxScale: 10, maxIntegerDigits: 15 } as const;

/** Percent of `part` in `whole`, rounded to two decimals; null when `whole` is not positive. */
export function percentOf(part: number, whole: number): number | null {
  if (!(whole > 0)) return null;
  return Math.round((part / whole) * 10_000) / 100;
}

/**
 * Value holdings with already-fetched quotes and exchange rates. Pure and deterministic:
 * money is computed with exact decimals and rounded once to minor units. A holding that
 * cannot be valued (no price, a currency mismatch, no rate) is kept with its reason and
 * left out of the totals, rather than being treated as zero.
 */
export function valuePortfolio(inputs: PortfolioInputs): PortfolioValuation {
  const notes = new Set<string>();
  const lines = inputs.holdings.map((holding) => safelyValueHolding(holding, inputs, notes));
  const valued = lines.filter((line) => line.baseValue !== null);
  const marketValue = valued.reduce((sum, line) => checkedSum(sum, line.baseValue as number), 0);
  let costBasis = 0;
  let gain = 0;
  let withoutCost = 0;
  for (const line of valued) {
    if (line.costBasis === null || line.unrealizedGain === null || line.fxRate === null) {
      withoutCost++;
      continue;
    }
    const convertedCost = checkedConvert(line.costBasis, line.fxRate);
    costBasis = checkedSum(costBasis, convertedCost);
    gain = checkedSum(gain, (line.baseValue as number) - convertedCost);
  }
  for (const line of valued) line.weightPercent = percentOf(line.baseValue as number, marketValue);
  if (valued.some((line) => line.currency !== inputs.baseCurrency)) {
    notes.add('Holdings in other currencies are converted at the latest rate. Their cost is converted at the same rate, so gains exclude currency movements.');
  }
  if (withoutCost) notes.add('Holdings without a cost basis are included in the value but not in cost or gain.');
  return {
    baseCurrency: inputs.baseCurrency,
    valuedAt: inputs.valuedAt,
    priceProvider: inputs.priceProvider,
    fxProvider: inputs.fxProvider,
    holdings: lines,
    totals: {
      marketValue,
      costBasis,
      unrealizedGain: gain,
      valuedHoldings: valued.length,
      unvaluedHoldings: lines.length - valued.length,
      holdingsWithoutCost: withoutCost,
    },
    notes: [...notes],
  };
}

function emptyLine(holding: FinanceHolding): HoldingValuation {
  return {
    holdingId: holding.id, symbol: holding.symbol, name: holding.name, quantity: holding.quantity, currency: holding.currency,
    price: null, priceAsOf: null, priceProvider: null, marketValue: null, costBasis: holding.costBasis ?? null,
    unrealizedGain: null, unrealizedGainPercent: null, fxRate: null, fxDate: null, baseValue: null, weightPercent: null, issue: null,
  };
}

/** One holding's arithmetic failing (an unusable price, a value too large) must not hide the others. */
function safelyValueHolding(holding: FinanceHolding, inputs: PortfolioInputs, notes: Set<string>): HoldingValuation {
  try {
    return valueHolding(holding, inputs, notes);
  } catch (error) {
    return { ...emptyLine(holding), issue: `Could not value this holding: ${(error as Error).message}` };
  }
}

function valueHolding(holding: FinanceHolding, inputs: PortfolioInputs, notes: Set<string>): HoldingValuation {
  const line = emptyLine(holding);
  const quote = inputs.quotes[holding.symbol];
  if (!quote) return { ...line, issue: 'No price was requested for this symbol.' };
  if ('error' in quote) return { ...line, issue: quote.error };
  // Never value a position in a currency the provider says it does not trade in.
  if (quote.value.currency && quote.value.currency !== holding.currency) {
    return { ...line, issue: `The provider prices ${holding.symbol} in ${quote.value.currency}, but the holding is in ${holding.currency}. Correct the holding currency.` };
  }
  if (!quote.value.currency) notes.add(`${inputs.priceProvider ?? 'The price provider'} does not report a currency, so prices are taken to be in each holding's currency.`);
  const value = toMinorUnits(multiplyDecimals(parseDecimal(holding.quantity, HOLDING_QUANTITY_LIMITS), parseDecimal(quote.value.price, PRICE_LIMITS)));
  Object.assign(line, { price: quote.value.price, priceAsOf: quote.value.asOf, priceProvider: quote.value.provider, marketValue: value });
  if (holding.costBasis !== undefined) {
    line.unrealizedGain = value - holding.costBasis;
    line.unrealizedGainPercent = percentOf(line.unrealizedGain, holding.costBasis);
  }
  if (holding.currency === inputs.baseCurrency) return { ...line, fxRate: '1', fxDate: quote.value.asOf, baseValue: value };
  const rate = inputs.rates[holding.currency];
  if (!rate || 'error' in rate) {
    return { ...line, issue: `No ${holding.currency} to ${inputs.baseCurrency} exchange rate${rate && 'error' in rate ? `: ${rate.error}` : '.'}` };
  }
  return { ...line, fxRate: rate.value.rate, fxDate: rate.value.date, baseValue: convertMinorUnits(value, parseDecimal(rate.value.rate, RATE_LIMITS)) };
}

function checkedConvert(amount: number, rate: string): number {
  try {
    return convertMinorUnits(amount, parseDecimal(rate, RATE_LIMITS));
  } catch {
    throw new MarketDataError('invalid_input', 'The portfolio total is too large to calculate exactly.');
  }
}

function checkedSum(left: number, right: number): number {
  const total = left + right;
  if (!Number.isSafeInteger(total)) throw new MarketDataError('invalid_input', 'The portfolio total is too large to calculate exactly.');
  return total;
}
