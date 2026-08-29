/**
 * Market data shared by the Finance services, agent tools and desktop host.
 *
 * Prices and exchange rates stay exact decimal strings (for example "243.4700") so a value is
 * never rounded before the calculation that uses it. Money derived from them is converted to
 * integer minor units only at the end, by the decimal helpers in services/finance/markets.
 */

/** Price providers a user can choose. Each needs the user's own API key. */
export const MARKET_PRICE_PROVIDERS = ['alphavantage', 'twelvedata'] as const;
export type MarketPriceProviderId = (typeof MARKET_PRICE_PROVIDERS)[number];

/** Non-secret market data preferences. The API key is stored separately by the host. */
export interface MarketDataSettings {
  /** Off by default: symbols and currencies are only sent to a provider after the user opts in. */
  enabled: boolean;
  /** 'none' keeps exchange rates available while price lookups report that no provider is set. */
  priceProvider: MarketPriceProviderId | 'none';
}

export const DEFAULT_MARKET_DATA_SETTINGS: MarketDataSettings = { enabled: false, priceProvider: 'none' };

/** Where a figure came from, so every price and rate can be cited. */
export interface MarketSource {
  /** Provider id, for example "alphavantage" or "frankfurter". */
  provider: string;
  /** ISO timestamp of the request that produced (or refreshed) the cached value. */
  fetchedAt: string;
}

export interface MarketQuote extends MarketSource {
  symbol: string;
  /** Last price as an exact decimal string. */
  price: string;
  /** Currency reported by the provider, when it reports one. */
  currency?: string;
  /** Trading day the price belongs to (YYYY-MM-DD). */
  asOf: string;
}

export interface PriceBar {
  date: string;
  /** Closing price as an exact decimal string. */
  close: string;
}

export interface PriceHistory extends MarketSource {
  symbol: string;
  currency?: string;
  /** Oldest first, one bar per trading day. */
  bars: PriceBar[];
}

export interface FxRate extends MarketSource {
  base: string;
  quote: string;
  /** Units of `quote` for one unit of `base`, as an exact decimal string. */
  rate: string;
  /** Date the rate was published for (YYYY-MM-DD). */
  date: string;
}

export type MarketDataErrorCode =
  | 'disabled'
  | 'not_configured'
  | 'invalid_input'
  | 'invalid_key'
  | 'rate_limited'
  | 'not_found'
  /** The key works, but the user's plan does not include this data. */
  | 'plan_limited'
  | 'unavailable'
  | 'invalid_response';

/** One holding valued at its latest price, in its own currency and in the workspace currency. */
export interface HoldingValuation {
  holdingId: string;
  symbol: string;
  name: string;
  quantity: string;
  currency: string;
  price: string | null;
  priceAsOf: string | null;
  priceProvider: string | null;
  /** quantity × price, in minor units of the holding currency. */
  marketValue: number | null;
  costBasis: number | null;
  /** marketValue − costBasis, in minor units of the holding currency. */
  unrealizedGain: number | null;
  unrealizedGainPercent: number | null;
  /** Rate used to convert into the workspace currency ("1" when they are the same). */
  fxRate: string | null;
  fxDate: string | null;
  /** marketValue converted into the workspace currency, in minor units. */
  baseValue: number | null;
  /** Share of the valued portfolio, in percent. */
  weightPercent: number | null;
  /** Why the holding could not be valued, when it could not. */
  issue: string | null;
}

export interface PortfolioValuation {
  baseCurrency: string;
  valuedAt: string;
  priceProvider: string | null;
  fxProvider: string;
  holdings: HoldingValuation[];
  totals: {
    /** Sum of valued holdings in the workspace currency (minor units). */
    marketValue: number;
    /** Converted cost of valued holdings that have a cost basis. */
    costBasis: number;
    /** marketValue − costBasis over the same holdings. */
    unrealizedGain: number;
    valuedHoldings: number;
    unvaluedHoldings: number;
    holdingsWithoutCost: number;
  };
  /** Plain-language caveats about how the figures were produced. */
  notes: string[];
}

export interface RiskMetrics {
  symbol: string;
  currency?: string;
  provider: string;
  fetchedAt: string;
  from: string;
  to: string;
  /** Number of daily closes used. */
  observations: number;
  periodReturnPercent: number;
  /** Annualized standard deviation of daily returns; null with fewer than 20 returns. */
  annualizedVolatilityPercent: number | null;
  /** Largest peak-to-trough fall, as a positive percentage (0 when prices never fell). */
  maxDrawdownPercent: number;
  drawdownPeak: string | null;
  drawdownTrough: string | null;
  notes: string[];
}

/**
 * What the holdings you have today would have done over a past period: today's quantities
 * valued at each day's closing price, converted at today's exchange rates. Descriptive only.
 */
export interface PortfolioRisk {
  baseCurrency: string;
  from: string;
  to: string;
  /** Trading days every included holding has a price for. */
  observations: number;
  periodReturnPercent: number;
  annualizedVolatilityPercent: number | null;
  maxDrawdownPercent: number;
  drawdownPeak: string | null;
  drawdownTrough: string | null;
  holdings: Array<{ symbol: string; weightPercent: number | null; periodReturnPercent: number; annualizedVolatilityPercent: number | null }>;
  /** Holdings left out, with the reason (no history, a currency mismatch, no rate). */
  excluded: Array<{ symbol: string; reason: string }>;
  /** Correlation of daily returns between included holdings (-1 to 1); null when undefined. */
  correlations: { symbols: string[]; matrix: Array<Array<number | null>> };
  /** Portfolio value per day in minor units of the base currency. */
  valueHistory: Array<{ date: string; value: number }>;
  priceProvider: string | null;
  fxProvider: string;
  notes: string[];
}

/** One reported quarter: earnings per share as reported and as analysts expected. */
export interface EarningsReport {
  /** Fiscal period end or report date (YYYY-MM-DD). */
  date: string;
  reportedEps: string | null;
  estimatedEps: string | null;
  surprisePercent: number | null;
}

/**
 * Company facts for a symbol, as far as the user's plan provides them. Figures are the
 * provider's own and are shown as reported; they are not used in any calculation.
 */
export interface CompanyFundamentals extends MarketSource {
  symbol: string;
  name: string | null;
  sector: string | null;
  industry: string | null;
  currency: string | null;
  /** Short company description, cut to a few hundred characters. */
  description: string | null;
  marketCapitalization: number | null;
  peRatio: number | null;
  epsTtm: string | null;
  dividendYieldPercent: number | null;
  profitMarginPercent: number | null;
  week52High: string | null;
  week52Low: string | null;
  /** Most recent quarters first. */
  earnings: EarningsReport[];
  /** Parts the provider or plan did not include, in plain words. */
  unavailable: string[];
}
