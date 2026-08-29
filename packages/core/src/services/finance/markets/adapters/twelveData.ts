import { z } from 'zod';
import type { CompanyFundamentals, MarketQuote, PriceHistory } from '../../../../types/financeMarkets.js';
import { isCalendarDate } from '../../validation.js';
import { majorUnitPrice, providerPrice } from '../providerValues.js';
import { collectParts, emptyFundamentals, newestEarnings, providerDecimal, providerDescription, providerNumber, providerText, ratioPercent } from '../fundamentals.js';
import { MarketDataError } from '../errors.js';
import { getJson, type FetchLike } from '../http.js';
import type { PriceProvider } from '../ports.js';

const MAX_BARS = 5000;

const errorSchema = z.object({ status: z.literal('error'), code: z.number().optional() });
const quoteSchema = z.object({ symbol: z.string(), close: z.string(), datetime: z.string(), currency: z.string().optional() });
const historySchema = z.object({
  meta: z.object({ currency: z.string().optional() }).partial(),
  values: z.array(z.object({ datetime: z.string(), close: z.string() })),
});

/**
 * Prices from Twelve Data with the user's own key. The free Basic plan allows 800 credits a
 * day and 8 a minute (one credit per symbol) and is meant for personal or test use.
 * The key travels in the recommended Authorization header, never in the URL.
 */
export class TwelveDataPriceProvider implements PriceProvider {
  readonly id = 'twelvedata';
  readonly label = 'Twelve Data';
  /** The free Basic plan allows 8 credits a minute (one per symbol). */
  readonly requestsPerMinute = 8;
  /** Profile, statistics and earnings. */
  readonly fundamentalsRequests = 3;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike,
    private readonly now: () => Date = () => new Date(),
    private readonly baseUrl = 'https://api.twelvedata.com'
  ) {}

  async quote(symbol: string): Promise<MarketQuote> {
    const body = await this.get('quote', { symbol }, symbol);
    const parsed = quoteSchema.safeParse(body);
    if (!parsed.success) throw new MarketDataError('invalid_response', 'Twelve Data sent a quote in an unexpected format.');
    const asOf = parsed.data.datetime.slice(0, 10);
    if (!isCalendarDate(asOf)) throw new MarketDataError('invalid_response', 'Twelve Data sent a quote without a valid date.');
    const { currency, price } = majorUnitPrice(parsed.data.currency, providerPrice(parsed.data.close, this.label));
    return { symbol, price, currency, asOf, provider: this.id, fetchedAt: this.now().toISOString() };
  }

  async dailyHistory(symbol: string, days: number): Promise<PriceHistory> {
    const outputsize = String(Math.min(Math.max(days, 1), MAX_BARS));
    const body = await this.get('time_series', { symbol, interval: '1day', outputsize }, symbol);
    const parsed = historySchema.safeParse(body);
    if (!parsed.success) throw new MarketDataError('invalid_response', 'Twelve Data sent prices in an unexpected format.');
    const reported = parsed.data.meta.currency;
    const bars = parsed.data.values
      .map((bar) => ({ date: bar.datetime.slice(0, 10), close: majorUnitPrice(reported, providerPrice(bar.close, this.label)).price }))
      .filter((bar) => isCalendarDate(bar.date))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!bars.length) throw new MarketDataError('not_found', `Twelve Data has no daily prices for ${symbol}.`);
    return { symbol, currency: majorUnitPrice(reported, '1').currency, bars, provider: this.id, fetchedAt: this.now().toISOString() };
  }

  /**
   * Profile and earnings (Grow plan and above) and key statistics (Pro and above), read
   * independently so each plan gets what it includes. The free Basic plan has none of them.
   */
  async fundamentals(symbol: string): Promise<CompanyFundamentals> {
    const result = emptyFundamentals(symbol, this.id, this.now().toISOString());
    return collectParts(result, [
      {
        label: 'Company profile',
        load: async () => {
          const body = (await this.get('profile', { symbol }, symbol)) as Record<string, unknown>;
          if (!providerText(body?.name)) throw new MarketDataError('not_found', `Twelve Data has no profile for ${symbol}.`);
          Object.assign(result, { name: providerText(body.name), sector: providerText(body.sector), industry: providerText(body.industry), description: providerDescription(body.description) });
        },
      },
      {
        label: 'Key statistics',
        load: async () => {
          const body = (await this.get('statistics', { symbol }, symbol)) as { meta?: Record<string, unknown>; statistics?: Record<string, Record<string, unknown>> };
          const stats = body?.statistics;
          if (!stats || typeof stats !== 'object') throw new MarketDataError('not_found', `Twelve Data has no statistics for ${symbol}.`);
          const financials = (stats.financials ?? {}) as Record<string, unknown>;
          const income = (financials.income_statement ?? {}) as Record<string, unknown>;
          Object.assign(result, {
            currency: providerText(body.meta?.currency, 3) ?? result.currency,
            marketCapitalization: providerNumber(stats.valuations_metrics?.market_capitalization),
            peRatio: providerNumber(stats.valuations_metrics?.trailing_pe),
            epsTtm: providerDecimal(income.diluted_eps_ttm),
            dividendYieldPercent: ratioPercent(stats.dividends_and_splits?.forward_annual_dividend_yield),
            profitMarginPercent: ratioPercent(financials.profit_margin),
            week52High: providerDecimal(stats.stock_price_summary?.fifty_two_week_high),
            week52Low: providerDecimal(stats.stock_price_summary?.fifty_two_week_low),
          });
        },
      },
      {
        label: 'Earnings history',
        load: async () => {
          const body = (await this.get('earnings', { symbol }, symbol)) as { earnings?: unknown };
          if (!Array.isArray(body?.earnings)) throw new MarketDataError('not_found', `Twelve Data has no earnings for ${symbol}.`);
          result.earnings = newestEarnings(body.earnings.map((row: Record<string, unknown>) => ({
            date: String(row.date ?? ''), reportedEps: providerDecimal(row.eps_actual), estimatedEps: providerDecimal(row.eps_estimate),
            surprisePercent: providerNumber(row.surprise_prc),
          })));
        },
      },
    ]);
  }

  private async get(path: string, params: Record<string, string>, symbol: string): Promise<unknown> {
    const body = await getJson(this.fetchImpl, {
      url: `${this.baseUrl}/${path}?${new URLSearchParams(params)}`,
      headers: { Authorization: `apikey ${this.apiKey}` },
      provider: this.label,
    });
    // Twelve Data can also report errors in the body of an HTTP 200 response.
    const error = errorSchema.safeParse(body);
    if (error.success) {
      const code = error.data.code;
      if (code === 401) throw new MarketDataError('invalid_key', 'Twelve Data rejected the API key. Check it in Settings.');
      if (code === 403) throw new MarketDataError('plan_limited', 'Your Twelve Data plan does not include this request.');
      if (code === 429) throw new MarketDataError('rate_limited', 'Twelve Data rate limit reached (8 a minute, 800 a day on the free plan). Try again later.');
      if (code === 400 || code === 404) throw new MarketDataError('not_found', `Twelve Data does not recognise ${symbol}, or your plan does not cover it.`);
      throw new MarketDataError('unavailable', 'Twelve Data refused the request. Try again later.');
    }
    return body;
  }
}
