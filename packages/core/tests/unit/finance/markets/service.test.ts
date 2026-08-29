import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrankfurterFxProvider } from '../../../../src/services/finance/markets/adapters/frankfurter.js';
import { TwelveDataPriceProvider } from '../../../../src/services/finance/markets/adapters/twelveData.js';
import { MarketDataCache } from '../../../../src/services/finance/markets/cache.js';
import { MarketDataError } from '../../../../src/services/finance/markets/errors.js';
import { getMarketDataService, setMarketDataConfigResolver } from '../../../../src/services/finance/markets/runtime.js';
import { MarketDataService } from '../../../../src/services/finance/markets/service.js';
import { fakeFetch, fixtures } from './fakeFetch.js';

let clock = 0;
const now = () => new Date(Date.UTC(2026, 10, 26) + clock);

function service(routes: Parameters<typeof fakeFetch>[0], cache = new MarketDataCache(null, () => clock)) {
  const fetch = fakeFetch(routes);
  const value = new MarketDataService({ prices: new TwelveDataPriceProvider('key', fetch, now), fx: new FrankfurterFxProvider(fetch, now), cache, now });
  return { value, fetch };
}

afterEach(() => {
  clock = 0;
  setMarketDataConfigResolver(undefined);
  vi.unstubAllEnvs();
});

describe('MarketDataService', () => {
  it('normalizes symbols and reuses fresh cached quotes', async () => {
    const { value, fetch } = service([['/quote', { body: fixtures.twelveQuote }]]);
    await value.quote(' aapl ');
    await value.quote('AAPL');
    expect(fetch.requests).toHaveLength(1);
    expect(fetch.requests[0].url).toContain('symbol=AAPL');
    clock += 31 * 60_000;
    await value.quote('AAPL');
    expect(fetch.requests).toHaveLength(2);
  });

  it('shares one request between simultaneous callers', async () => {
    const { value, fetch } = service([['/quote', { body: fixtures.twelveQuote }]]);
    await Promise.all([value.quote('AAPL'), value.quote('AAPL'), value.quote('aapl')]);
    expect(fetch.requests).toHaveLength(1);
  });

  it('rejects unsafe symbols before any request is built', async () => {
    const { value, fetch } = service([]);
    for (const bad of ['AAPL&apikey=x', '../etc', 'A B', '', 'X'.repeat(30)]) {
      await expect(value.quote(bad)).rejects.toMatchObject({ code: 'invalid_input' });
    }
    expect(fetch.requests).toHaveLength(0);
  });

  it('remembers an unknown symbol for a while so it does not use up the daily quota', async () => {
    const { value, fetch } = service([['/quote', { body: { code: 400, status: 'error' } }]]);
    await expect(value.quote('NOPE')).rejects.toMatchObject({ code: 'not_found' });
    await expect(value.quote('NOPE')).rejects.toMatchObject({ code: 'not_found' });
    expect(fetch.requests).toHaveLength(1);
  });

  it('does not cache temporary failures', async () => {
    const { value, fetch } = service([['/quote', { status: 503, body: {} }]]);
    await expect(value.quote('AAPL')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(value.quote('AAPL')).rejects.toMatchObject({ code: 'unavailable' });
    expect(fetch.requests).toHaveLength(2);
  });

  it('returns one result per symbol and stops after the quota is spent', async () => {
    const { value, fetch } = service([
      ['symbol=AAPL', { body: fixtures.twelveQuote }],
      ['symbol=NOPE', { body: { code: 404, status: 'error' } }],
      ['symbol=MSFT', { body: { code: 429, status: 'error' } }],
    ]);
    const results = await value.quotes(['AAPL', 'NOPE', 'MSFT', 'GOOG', 'aapl']);
    expect(results.map((result) => [result.symbol, 'quote' in result ? 'ok' : result.error.code])).toEqual([
      ['AAPL', 'ok'],
      ['NOPE', 'not_found'],
      ['MSFT', 'rate_limited'],
      ['GOOG', 'rate_limited'],
    ]);
    expect(fetch.requests).toHaveLength(3);
  });

  it('validates history length and rate dates', async () => {
    const { value } = service([['/v2/rates', { body: fixtures.frankfurterRates }]]);
    await expect(value.history('AAPL', 1)).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(value.history('AAPL', 401)).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(value.fxRate('USD', 'PKR', '2099-01-01')).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(value.fxRate('USD', 'XYZ')).rejects.toMatchObject({ code: 'invalid_input' });
    expect((await value.fxRate('usd', 'pkr')).rate).toBe('276.99');
  });

  it('explains when no price provider is set up, while rates still work', async () => {
    const fetch = fakeFetch([['/v2/rates', { body: fixtures.frankfurterRates }]]);
    const value = new MarketDataService({ fx: new FrankfurterFxProvider(fetch, now), cache: new MarketDataCache(null), now });
    await expect(value.quote('AAPL')).rejects.toMatchObject({ code: 'not_configured' });
    expect(value.priceProviderLabel).toBeNull();
    expect((await value.fxRate('USD', 'PKR')).rate).toBe('276.99');
  });
});

describe('MarketDataCache', () => {
  it('persists to a private file and survives an unreadable one', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-market-cache-'));
    try {
      const file = path.join(dir, 'cache.json');
      const writer = new MarketDataCache(file, () => 1000);
      writer.set('a', { price: '1' });
      writer.flush();
      expect(new MarketDataCache(file, () => 1500).get('a')).toEqual({ value: { price: '1' }, ageMs: 500 });
      fs.writeFileSync(file, '{not json');
      expect(new MarketDataCache(file).get('a')).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('evicts the oldest entries beyond its size limit', () => {
    const cache = new MarketDataCache(null, () => 0, 2);
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toMatchObject({ value: 3 });
  });
});

describe('getMarketDataService', () => {
  it('is disabled until the host says market data is on', () => {
    expect(() => getMarketDataService()).toThrow(MarketDataError);
    setMarketDataConfigResolver(() => ({ settings: { enabled: false, priceProvider: 'twelvedata' }, apiKey: 'k' }));
    expect(() => getMarketDataService()).toThrow(/turned off/);
  });

  it('reuses the service until the provider or key changes', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-market-home-'));
    vi.stubEnv('FLEXCREW_HOME', home);
    try {
      let config = { settings: { enabled: true, priceProvider: 'twelvedata' as const }, apiKey: 'one' };
      setMarketDataConfigResolver(() => config);
      const first = getMarketDataService();
      expect(getMarketDataService()).toBe(first);
      expect(first.priceProviderLabel).toBe('Twelve Data');
      config = { ...config, apiKey: 'two' };
      expect(getMarketDataService()).not.toBe(first);
    } finally {
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});
