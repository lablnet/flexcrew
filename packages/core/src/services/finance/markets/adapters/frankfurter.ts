import { z } from 'zod';
import type { FxRate } from '../../../../types/financeMarkets.js';
import { decimalFromProviderNumber } from '../decimal.js';
import { MarketDataError } from '../errors.js';
import { getJson, type FetchLike } from '../http.js';
import type { FxProvider } from '../ports.js';

const RATE_SCALE = 10;
const rows = z.array(z.object({ date: z.string(), base: z.string(), quote: z.string(), rate: z.union([z.number(), z.string()]) }));

/**
 * Exchange rates from Frankfurter (https://frankfurter.dev): free, no API key, commercial use
 * and caching allowed. Rates blend central-bank sources, which is why PKR is available.
 */
export class FrankfurterFxProvider implements FxProvider {
  readonly id = 'frankfurter';
  readonly label = 'Frankfurter';

  constructor(
    private readonly fetchImpl: FetchLike,
    private readonly now: () => Date = () => new Date(),
    private readonly baseUrl = 'https://api.frankfurter.dev'
  ) {}

  async rate(base: string, quote: string, date?: string): Promise<FxRate> {
    const fetchedAt = this.now().toISOString();
    if (base === quote) return { base, quote, rate: '1', date: date ?? fetchedAt.slice(0, 10), provider: this.id, fetchedAt };
    const params = new URLSearchParams({ base, quotes: quote });
    if (date) params.set('date', date);
    const body = await getJson(this.fetchImpl, { url: `${this.baseUrl}/v2/rates?${params}`, provider: this.label });
    const parsed = rows.safeParse(body);
    if (!parsed.success) throw new MarketDataError('invalid_response', 'Frankfurter sent rates in an unexpected format.');
    const row = parsed.data.find((value) => value.base === base && value.quote === quote);
    if (!row) throw new MarketDataError('not_found', `Frankfurter has no ${base}/${quote} rate${date ? ` for ${date}` : ''}.`);
    return { base, quote, rate: decimalFromProviderNumber(row.rate, RATE_SCALE), date: row.date, provider: this.id, fetchedAt };
  }

  /** Daily rates over a date range in one request (Frankfurter returns one row per published day). */
  async rateSeries(base: string, quote: string, from: string, to: string): Promise<FxRate[]> {
    const fetchedAt = this.now().toISOString();
    const params = new URLSearchParams({ base, quotes: quote, from, to });
    const body = await getJson(this.fetchImpl, { url: `${this.baseUrl}/v2/rates?${params}`, provider: this.label });
    const parsed = rows.safeParse(body);
    if (!parsed.success) throw new MarketDataError('invalid_response', 'Frankfurter sent rates in an unexpected format.');
    const series = parsed.data
      .filter((row) => row.base === base && row.quote === quote)
      .map((row) => ({ base, quote, rate: decimalFromProviderNumber(row.rate, RATE_SCALE), date: row.date, provider: this.id, fetchedAt }))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (!series.length) throw new MarketDataError('not_found', `Frankfurter has no ${base}/${quote} rates between ${from} and ${to}.`);
    return series;
  }
}
