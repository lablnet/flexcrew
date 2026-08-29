import { describe, expect, it } from 'vitest';
import { AlphaVantagePriceProvider } from '../../../../src/services/finance/markets/adapters/alphaVantage.js';
import { FrankfurterFxProvider } from '../../../../src/services/finance/markets/adapters/frankfurter.js';
import { TwelveDataPriceProvider } from '../../../../src/services/finance/markets/adapters/twelveData.js';
import { MarketDataError } from '../../../../src/services/finance/markets/errors.js';
import { fakeFetch, fixtures } from './fakeFetch.js';

const now = () => new Date('2026-11-26T10:00:00Z');
const SECRET = 'secret-key-123';

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(MarketDataError);
    expect((error as Error).message).not.toContain(SECRET);
    return (error as MarketDataError).code;
  }
  throw new Error('Expected a MarketDataError');
}

describe('AlphaVantagePriceProvider', () => {
  it('reads a quote and the compact daily history oldest first', async () => {
    const fetch = fakeFetch([
      ['function=GLOBAL_QUOTE', { body: fixtures.alphaQuote }],
      ['function=TIME_SERIES_DAILY', { body: fixtures.alphaHistory }],
    ]);
    const provider = new AlphaVantagePriceProvider(SECRET, fetch, now);
    expect(await provider.quote('IBM')).toEqual({ symbol: 'IBM', price: '243.4700', asOf: '2026-11-25', provider: 'alphavantage', fetchedAt: '2026-11-26T10:00:00.000Z' });
    const history = await provider.dailyHistory('IBM', 2);
    expect(history.bars).toEqual([{ date: '2026-11-24', close: '235.6200' }, { date: '2026-11-25', close: '243.4700' }]);
    expect(fetch.requests[1].url).toContain('outputsize=compact');
  });

  it('maps notices sent with HTTP 200 to clear errors', async () => {
    const provider = (body: unknown) => new AlphaVantagePriceProvider(SECRET, fakeFetch([['query', { body }]]), now);
    expect(await errorCode(provider(fixtures.alphaRateLimit).quote('IBM'))).toBe('rate_limited');
    expect(await errorCode(provider(fixtures.alphaDemoNotice).quote('IBM'))).toBe('invalid_key');
    expect(await errorCode(provider({ Information: 'This is a premium endpoint.' }).quote('IBM'))).toBe('plan_limited');
    expect(await errorCode(provider({ 'Error Message': 'Invalid API call.' }).quote('NOPE'))).toBe('not_found');
    expect(await errorCode(provider({ 'Global Quote': {} }).quote('NOPE'))).toBe('not_found');
    expect(await errorCode(provider({ 'Global Quote': { '05. price': '1e5', '07. latest trading day': '2026-11-25' } }).quote('IBM'))).toBe('invalid_response');
  });

  it('never puts the key in an error when the network fails', async () => {
    const provider = new AlphaVantagePriceProvider(SECRET, fakeFetch([['query', new Error(`connect failed https://x/?apikey=${SECRET}`)]]), now);
    expect(await errorCode(provider.quote('IBM'))).toBe('unavailable');
  });
});

describe('TwelveDataPriceProvider', () => {
  it('sends the key in the Authorization header, not the URL', async () => {
    const fetch = fakeFetch([['/quote', { body: fixtures.twelveQuote }]]);
    const quote = await new TwelveDataPriceProvider(SECRET, fetch, now).quote('AAPL');
    expect(quote).toMatchObject({ symbol: 'AAPL', price: '355.57999', currency: 'USD', asOf: '2026-11-25', provider: 'twelvedata' });
    expect(fetch.requests[0].url).not.toContain(SECRET);
    expect(fetch.requests[0].headers.Authorization).toBe(`apikey ${SECRET}`);
  });

  it('returns history oldest first with the reported currency', async () => {
    const fetch = fakeFetch([['/time_series', { body: fixtures.twelveHistory }]]);
    const history = await new TwelveDataPriceProvider(SECRET, fetch, now).dailyHistory('AAPL', 3);
    expect(history.currency).toBe('USD');
    expect(history.bars.map((bar) => bar.date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25']);
    expect(fetch.requests[0].url).toContain('outputsize=3');
  });

  it('maps HTTP and in-body errors', async () => {
    const provider = (reply: { status?: number; body: unknown }) => new TwelveDataPriceProvider(SECRET, fakeFetch([['api', reply]]), now);
    expect(await errorCode(provider({ status: 401, body: fixtures.twelveBadKey }).quote('AAPL'))).toBe('invalid_key');
    expect(await errorCode(provider({ body: fixtures.twelveBadKey }).quote('AAPL'))).toBe('invalid_key');
    expect(await errorCode(provider({ body: { code: 429, status: 'error' } }).quote('AAPL'))).toBe('rate_limited');
    expect(await errorCode(provider({ status: 429, body: {} }).quote('AAPL'))).toBe('rate_limited');
    expect(await errorCode(provider({ body: { code: 400, status: 'error' } }).quote('NOPE'))).toBe('not_found');
    expect(await errorCode(provider({ status: 500, body: 'oops' }).quote('AAPL'))).toBe('unavailable');
    expect(await errorCode(provider({ body: 'not json' }).quote('AAPL'))).toBe('invalid_response');
  });
});

describe('FrankfurterFxProvider', () => {
  it('reads a rate, asking for a date only when given', async () => {
    const fetch = fakeFetch([['/v2/rates', { body: fixtures.frankfurterRates }]]);
    const provider = new FrankfurterFxProvider(fetch, now);
    expect(await provider.rate('USD', 'PKR')).toMatchObject({ base: 'USD', quote: 'PKR', rate: '276.99', date: '2026-11-26', provider: 'frankfurter' });
    await provider.rate('USD', 'PKR', '2026-11-20');
    expect(fetch.requests[0].url).not.toContain('date=');
    expect(fetch.requests[1].url).toContain('date=2026-11-20');
  });

  it('answers 1 for the same currency without a request', async () => {
    const fetch = fakeFetch([]);
    expect((await new FrankfurterFxProvider(fetch, now).rate('USD', 'USD')).rate).toBe('1');
    expect(fetch.requests).toHaveLength(0);
  });

  it('reports a missing pair and malformed answers', async () => {
    expect(await errorCode(new FrankfurterFxProvider(fakeFetch([['rates', { body: [] }]]), now).rate('USD', 'PKR'))).toBe('not_found');
    expect(await errorCode(new FrankfurterFxProvider(fakeFetch([['rates', { body: { rates: {} } }]]), now).rate('USD', 'PKR'))).toBe('invalid_response');
  });
});
