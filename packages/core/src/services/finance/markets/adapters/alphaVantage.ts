import { z } from 'zod';
import type { CompanyFundamentals, MarketQuote, PriceHistory } from '../../../../types/financeMarkets.js';
import { isCalendarDate } from '../../validation.js';
import { providerPrice } from '../providerValues.js';
import { collectParts, emptyFundamentals, newestEarnings, providerDecimal, providerDescription, providerNumber, providerText, ratioPercent } from '../fundamentals.js';
import { MarketDataError } from '../errors.js';
import { getJson, type FetchLike } from '../http.js';
import type { PriceProvider } from '../ports.js';

/** The free tier returns at most the latest 100 daily bars ("compact"). */
const COMPACT_BARS = 100;

const quoteSchema = z.object({
  'Global Quote': z.object({ '01. symbol': z.string(), '05. price': z.string(), '07. latest trading day': z.string() }).partial(),
});
const historySchema = z.object({ 'Time Series (Daily)': z.record(z.string(), z.object({ '4. close': z.string() })) });

/**
 * Prices from Alpha Vantage with the user's own key. The free key allows 25 requests a day
 * for personal, non-commercial use; quotes are end-of-day. The API does not report a
 * currency, so valuations rely on the currency the user gave the holding.
 */
export class AlphaVantagePriceProvider implements PriceProvider {
  readonly id = 'alphavantage';
  readonly label = 'Alpha Vantage';
  /** Overview and earnings. */
  readonly fundamentalsRequests = 2;

  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: FetchLike,
    private readonly now: () => Date = () => new Date(),
    private readonly baseUrl = 'https://www.alphavantage.co'
  ) {}

  async quote(symbol: string): Promise<MarketQuote> {
    const body = await this.query({ function: 'GLOBAL_QUOTE', symbol });
    const parsed = quoteSchema.safeParse(body);
    const quote = parsed.success ? parsed.data['Global Quote'] : undefined;
    // An unknown symbol comes back as an empty "Global Quote" object with HTTP 200.
    if (!quote?.['05. price']) throw new MarketDataError('not_found', `Alpha Vantage has no quote for ${symbol}.`);
    const asOf = quote['07. latest trading day'] ?? '';
    if (!isCalendarDate(asOf)) throw new MarketDataError('invalid_response', 'Alpha Vantage sent a quote without a valid trading day.');
    return { symbol, price: this.price(quote['05. price']), asOf, provider: this.id, fetchedAt: this.now().toISOString() };
  }

  async dailyHistory(symbol: string, days: number): Promise<PriceHistory> {
    const body = await this.query({ function: 'TIME_SERIES_DAILY', symbol, outputsize: 'compact' });
    const parsed = historySchema.safeParse(body);
    if (!parsed.success) throw new MarketDataError('not_found', `Alpha Vantage has no daily prices for ${symbol}.`);
    const bars = Object.entries(parsed.data['Time Series (Daily)'])
      .filter(([date]) => isCalendarDate(date))
      .map(([date, bar]) => ({ date, close: this.price(bar['4. close']) }))
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-Math.min(days, COMPACT_BARS));
    if (!bars.length) throw new MarketDataError('not_found', `Alpha Vantage has no daily prices for ${symbol}.`);
    return { symbol, bars, provider: this.id, fetchedAt: this.now().toISOString() };
  }

  /**
   * Company Overview (a premium function on Alpha Vantage) and Earnings (on free keys), read
   * independently so a free key still gets the earnings history.
   */
  async fundamentals(symbol: string): Promise<CompanyFundamentals> {
    const result = emptyFundamentals(symbol, this.id, this.now().toISOString());
    return collectParts(result, [
      {
        label: 'Company overview',
        load: async () => {
          const body = (await this.query({ function: 'OVERVIEW', symbol })) as Record<string, unknown>;
          if (!body || typeof body !== 'object' || !providerText(body.Symbol)) throw new MarketDataError('not_found', `Alpha Vantage has no overview for ${symbol}.`);
          Object.assign(result, {
            name: providerText(body.Name), sector: providerText(body.Sector), industry: providerText(body.Industry),
            currency: providerText(body.Currency, 3), description: providerDescription(body.Description),
            marketCapitalization: providerNumber(body.MarketCapitalization), peRatio: providerNumber(body.PERatio),
            epsTtm: providerDecimal(body.EPS), dividendYieldPercent: ratioPercent(body.DividendYield),
            profitMarginPercent: ratioPercent(body.ProfitMargin), week52High: providerDecimal(body['52WeekHigh']), week52Low: providerDecimal(body['52WeekLow']),
          });
        },
      },
      {
        label: 'Earnings history',
        load: async () => {
          const body = (await this.query({ function: 'EARNINGS', symbol })) as { quarterlyEarnings?: unknown };
          if (!Array.isArray(body?.quarterlyEarnings)) throw new MarketDataError('not_found', `Alpha Vantage has no earnings for ${symbol}.`);
          result.earnings = newestEarnings(body.quarterlyEarnings.map((row: Record<string, unknown>) => ({
            date: String(row.fiscalDateEnding ?? ''), reportedEps: providerDecimal(row.reportedEPS), estimatedEps: providerDecimal(row.estimatedEPS),
            surprisePercent: providerNumber(row.surprisePercentage),
          })));
        },
      },
    ]);
  }

  private async query(params: Record<string, string>): Promise<unknown> {
    const search = new URLSearchParams({ ...params, apikey: this.apiKey });
    const body = await getJson(this.fetchImpl, { url: `${this.baseUrl}/query?${search}`, provider: this.label });
    this.throwOnNotice(body, params.symbol ?? '');
    return body;
  }

  /** Alpha Vantage reports limits and errors as HTTP 200 with a "Note"/"Information"/"Error Message" field. */
  private throwOnNotice(body: unknown, symbol: string): void {
    if (!body || typeof body !== 'object') return;
    const record = body as Record<string, unknown>;
    const notice = [record.Note, record.Information].find((value): value is string => typeof value === 'string');
    if (notice) {
      const text = notice.toLowerCase();
      // The free-tier limit notice also mentions premium plans, so check for the limit first.
      if (text.includes('rate limit') || text.includes('requests per day') || text.includes('call frequency')) {
        throw new MarketDataError('rate_limited', 'Alpha Vantage daily limit reached (25 requests a day on a free key). Try again tomorrow or use a paid key.');
      }
      if (text.includes('premium')) throw new MarketDataError('plan_limited', 'This Alpha Vantage request needs a premium plan.');
      if (text.includes('api key') || text.includes('apikey')) throw new MarketDataError('invalid_key', 'Alpha Vantage rejected the API key. Check it in Settings.');
      throw new MarketDataError('unavailable', 'Alpha Vantage refused the request. Try again later.');
    }
    if (typeof record['Error Message'] === 'string') {
      throw new MarketDataError('not_found', `Alpha Vantage does not recognise ${symbol || 'that symbol'}.`);
    }
  }

  private price(value: string): string {
    return providerPrice(value, this.label);
  }
}
