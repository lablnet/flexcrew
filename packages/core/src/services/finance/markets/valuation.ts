import type { FinanceHolding } from '../../../types/finance.js';
import type { FxRate, MarketQuote, PortfolioRisk, PortfolioValuation, PriceHistory } from '../../../types/financeMarkets.js';
import { MarketDataError } from './errors.js';
import { valuePortfolio, type Lookup } from './portfolio.js';
import { computePortfolioRisk } from './portfolioRisk.js';
import { FRESH_QUOTE_MAX_AGE_MS, type MarketDataService } from './service.js';

/**
 * Fetch what a set of holdings needs (one quote per symbol, one rate per foreign currency)
 * and value them. Shared by the Finance agent tool and the desktop Portfolio tab so both
 * show the same figures. Lookup failures become per-holding reasons, never zeros.
 * `fresh` (a user pressed Refresh) reuses only answers younger than a minute.
 */
export async function valueHoldings(
  service: MarketDataService,
  holdings: FinanceHolding[],
  baseCurrency: string,
  options: { fresh?: boolean; now?: () => Date } = {}
): Promise<PortfolioValuation> {
  const lookup = options.fresh ? { maxAgeMs: FRESH_QUOTE_MAX_AGE_MS } : {};
  const quotes: Record<string, Lookup<MarketQuote>> = {};
  if (holdings.length) {
    for (const result of await service.quotes(holdings.map((holding) => holding.symbol), lookup)) {
      quotes[result.symbol] = 'quote' in result ? { value: result.quote } : { error: result.error.message };
    }
  }
  const rates: Record<string, Lookup<FxRate>> = {};
  for (const currency of new Set(holdings.map((holding) => holding.currency).filter((value) => value !== baseCurrency))) {
    try {
      rates[currency] = { value: await service.fxRate(currency, baseCurrency, undefined, lookup) };
    } catch (error) {
      if (!(error instanceof MarketDataError)) throw error;
      rates[currency] = { error: error.message };
    }
  }
  return valuePortfolio({
    holdings, baseCurrency, quotes, rates,
    priceProvider: service.priceProviderLabel, fxProvider: service.fxProviderLabel, valuedAt: (options.now ?? (() => new Date()))().toISOString(),
  });
}

/** Trading days of history used for portfolio risk: about five months, within free plan limits. */
export const PORTFOLIO_RISK_DAYS = 100;

/**
 * Fetch each holding's daily history and today's exchange rates, then measure the portfolio.
 * All history requests share one pacing budget, so a large portfolio on a free plan reports
 * the limit for the remaining holdings instead of waiting for many minutes.
 */
export async function measurePortfolioRisk(service: MarketDataService, holdings: FinanceHolding[], baseCurrency: string, days = PORTFOLIO_RISK_DAYS): Promise<PortfolioRisk> {
  const pacing = service.newBudget();
  const histories: Record<string, Lookup<PriceHistory>> = {};
  for (const holding of holdings) {
    try {
      histories[holding.symbol] = { value: await service.history(holding.symbol, days, { pacing }) };
    } catch (error) {
      if (!(error instanceof MarketDataError)) throw error;
      histories[holding.symbol] = { error: error.message };
    }
  }
  const rates: Record<string, Lookup<FxRate>> = {};
  for (const currency of new Set(holdings.map((holding) => holding.currency).filter((value) => value !== baseCurrency))) {
    try {
      rates[currency] = { value: await service.fxRate(currency, baseCurrency) };
    } catch (error) {
      if (!(error instanceof MarketDataError)) throw error;
      rates[currency] = { error: error.message };
    }
  }
  return computePortfolioRisk({ holdings, baseCurrency, histories, rates, priceProvider: service.priceProviderLabel, fxProvider: service.fxProviderLabel });
}
