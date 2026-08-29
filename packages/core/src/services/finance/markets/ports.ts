import type { CompanyFundamentals, FxRate, MarketQuote, PriceHistory } from '../../../types/financeMarkets.js';

/**
 * Ports implemented by provider adapters. Inputs are already normalized (upper-case symbol,
 * supported currency, past calendar date); adapters only translate to and from one API.
 */
export interface PriceProvider {
  readonly id: string;
  /** Human-readable name used in citations and errors. */
  readonly label: string;
  /** Live requests allowed per minute on the plan; the service paces to it. Absent means no pacing. */
  readonly requestsPerMinute?: number;
  quote(symbol: string): Promise<MarketQuote>;
  /** Most recent daily closes, oldest first; `days` is an upper bound, not a guarantee. */
  dailyHistory(symbol: string, days: number): Promise<PriceHistory>;
  /**
   * Company facts and recent earnings. Optional: a provider without them omits it. Parts the
   * user's plan does not cover are listed in `unavailable` instead of failing the whole lookup.
   */
  fundamentals?(symbol: string): Promise<CompanyFundamentals>;
  /** Provider requests one `fundamentals` call makes, so pacing reserves that many slots. */
  readonly fundamentalsRequests?: number;
}

export interface FxProvider {
  readonly id: string;
  readonly label: string;
  /** Rate for `date`, or the latest published rate when no date is given. */
  rate(base: string, quote: string, date?: string): Promise<FxRate>;
  /** Every published rate between two dates (inclusive), oldest first; days without a rate are absent. */
  rateSeries?(base: string, quote: string, from: string, to: string): Promise<FxRate[]>;
}
