import { describe, expect, it } from 'vitest';
import { AlphaVantagePriceProvider } from '../../../../src/services/finance/markets/adapters/alphaVantage.js';
import { TwelveDataPriceProvider } from '../../../../src/services/finance/markets/adapters/twelveData.js';
import { MarketDataCache } from '../../../../src/services/finance/markets/cache.js';
import { providerDecimal, providerNumber, ratioPercent } from '../../../../src/services/finance/markets/fundamentals.js';
import { createMarketDataService } from '../../../../src/services/finance/markets/runtime.js';
import { fakeFetch } from './fakeFetch.js';

// Shapes captured from the providers' demo keys on 2026-11-26 (trimmed).
const alphaOverview = {
  Symbol: 'IBM', AssetType: 'Common Stock', Name: 'International Business Machines', Description: 'IBM is an American multinational technology company.',
  Currency: 'USD', Sector: 'TECHNOLOGY', Industry: 'COMPUTER & OFFICE EQUIPMENT', MarketCapitalization: '226000000000', PERatio: '31.25', EPS: '7.79',
  DividendYield: '0.0274', ProfitMargin: '0.0869', '52WeekHigh': '255.00', '52WeekLow': '180.10',
};
const alphaEarnings = {
  symbol: 'IBM',
  annualEarnings: [{ fiscalDateEnding: '2025-12-31', reportedEPS: '11.57' }],
  quarterlyEarnings: [
    { fiscalDateEnding: '2026-06-30', reportedDate: '2026-07-20', reportedEPS: '2.80', estimatedEPS: '2.65', surprise: '0.15', surprisePercentage: '5.66' },
    { fiscalDateEnding: '2026-09-30', reportedDate: '2026-10-20', reportedEPS: '2.65', estimatedEPS: 'None', surprise: 'None', surprisePercentage: 'None' },
  ],
};
const premiumNotice = { Information: 'Thank you for using Alpha Vantage! This is a premium endpoint. You may subscribe to any of the premium plans at https://www.alphavantage.co/premium/ to instantly unlock all premium endpoints' };
const twelveProfile = { symbol: 'AAPL', name: 'Apple Inc.', exchange: 'NASDAQ', sector: 'Technology', industry: 'Consumer Electronics', description: 'Apple Inc. designs consumer electronics.' };
const twelveStatistics = {
  meta: { symbol: 'AAPL', currency: 'USD' },
  statistics: {
    valuations_metrics: { market_capitalization: 5167353130238, trailing_pe: 39.59688 },
    financials: { profit_margin: 0.27604, income_statement: { diluted_eps_ttm: 8.98 } },
    stock_price_summary: { fifty_two_week_high: 360.83, fifty_two_week_low: 243.42 },
    dividends_and_splits: { forward_annual_dividend_yield: 0.0042 },
  },
};
const twelveEarnings = { meta: { symbol: 'AAPL' }, earnings: [{ date: '2026-07-30', eps_estimate: 1.89, eps_actual: 2.02, surprise_prc: 6.88 }, { date: '2026-11-02', eps_estimate: 1.98, eps_actual: 2.1, surprise_prc: 6.06 }], status: 'ok' };
const planError = { code: 403, message: 'This endpoint is available starting with the Grow plan.', status: 'error' };

describe('reading provider values', () => {
  it('treats placeholders as missing and keeps reported decimals', () => {
    expect(providerNumber('None')).toBeNull();
    expect(providerNumber('-')).toBeNull();
    expect(providerNumber('31.25')).toBe(31.25);
    expect(providerDecimal('-0.5')).toBe('-0.5');
    expect(providerDecimal(2.1)).toBe('2.1');
    expect(ratioPercent('0.0274')).toBe(2.74);
  });
});

describe('Alpha Vantage fundamentals', () => {
  it('combines the overview and earnings, newest quarter first', async () => {
    const fetch = fakeFetch([['function=OVERVIEW', { body: alphaOverview }], ['function=EARNINGS', { body: alphaEarnings }]]);
    const result = await new AlphaVantagePriceProvider('k', fetch).fundamentals('IBM');
    expect(result).toMatchObject({ name: 'International Business Machines', sector: 'TECHNOLOGY', currency: 'USD', peRatio: 31.25, epsTtm: '7.79', dividendYieldPercent: 2.74, profitMarginPercent: 8.69, week52High: '255', unavailable: [] });
    expect(result.earnings).toEqual([
      { date: '2026-09-30', reportedEps: '2.65', estimatedEps: null, surprisePercent: null },
      { date: '2026-06-30', reportedEps: '2.8', estimatedEps: '2.65', surprisePercent: 5.66 },
    ]);
  });

  it('still returns earnings on a free key, and says the overview needs a premium plan', async () => {
    const fetch = fakeFetch([['function=OVERVIEW', { body: premiumNotice }], ['function=EARNINGS', { body: alphaEarnings }]]);
    const result = await new AlphaVantagePriceProvider('k', fetch).fundamentals('IBM');
    expect(result.name).toBeNull();
    expect(result.earnings).toHaveLength(2);
    expect(result.unavailable).toEqual(['Company overview is not included in your plan.']);
  });
});

describe('Twelve Data fundamentals', () => {
  it('reads profile, statistics and earnings on a plan that includes them', async () => {
    const fetch = fakeFetch([['/profile', { body: twelveProfile }], ['/statistics', { body: twelveStatistics }], ['/earnings', { body: twelveEarnings }]]);
    const result = await new TwelveDataPriceProvider('k', fetch).fundamentals('AAPL');
    expect(result).toMatchObject({ name: 'Apple Inc.', industry: 'Consumer Electronics', currency: 'USD', marketCapitalization: 5167353130238, peRatio: 39.59688, epsTtm: '8.98', profitMarginPercent: 27.6, dividendYieldPercent: 0.42, unavailable: [] });
    expect(result.earnings[0]).toEqual({ date: '2026-11-02', reportedEps: '2.1', estimatedEps: '1.98', surprisePercent: 6.06 });
  });

  it('reports which parts a Grow plan lacks, and fails clearly on the free plan', async () => {
    const grow = fakeFetch([['/profile', { body: twelveProfile }], ['/statistics', { status: 403, body: planError }], ['/earnings', { body: twelveEarnings }]]);
    expect((await new TwelveDataPriceProvider('k', grow).fundamentals('AAPL')).unavailable).toEqual(['Key statistics is not included in your plan.']);
    const basic = fakeFetch([['api', { body: planError }]]);
    await expect(new TwelveDataPriceProvider('k', basic).fundamentals('AAPL')).rejects.toMatchObject({ code: 'plan_limited' });
  });

  it('still fails the whole lookup for a bad key instead of hiding it', async () => {
    const fetch = fakeFetch([['api', { status: 401, body: { code: 401, status: 'error' } }]]);
    await expect(new TwelveDataPriceProvider('k', fetch).fundamentals('AAPL')).rejects.toMatchObject({ code: 'invalid_key' });
  });
});

describe('MarketDataService.fundamentals', () => {
  it('caches company details for a day and needs a price provider', async () => {
    const fetch = fakeFetch([['/profile', { body: twelveProfile }], ['/statistics', { body: twelveStatistics }], ['/earnings', { body: twelveEarnings }]]);
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'k' }, fetch, new MarketDataCache(null));
    await service.fundamentals('aapl');
    await service.fundamentals('AAPL');
    expect(fetch.requests).toHaveLength(3);
    const none = createMarketDataService({ settings: { enabled: true, priceProvider: 'none' } }, fakeFetch([]), new MarketDataCache(null));
    await expect(none.fundamentals('AAPL')).rejects.toMatchObject({ code: 'not_configured' });
  });
});

describe('fundamentals review fixes', () => {
  it('reserves one pacing slot per provider request and remembers a plan limit', async () => {
    let time = Date.UTC(2026, 10, 26);
    const sleeps: number[] = [];
    const planError = { code: 403, status: 'error', message: 'Upgrade' };
    const fetch = fakeFetch([['/quote', (url) => ({ body: { symbol: new URL(url).searchParams.get('symbol'), close: '1', datetime: '2026-11-25', currency: 'USD' } })], ['api', { body: planError }]]);
    const { MarketDataService } = await import('../../../../src/services/finance/markets/service.js');
    const { FrankfurterFxProvider } = await import('../../../../src/services/finance/markets/adapters/frankfurter.js');
    const now = () => new Date(time);
    const service = new MarketDataService({ prices: new TwelveDataPriceProvider('k', fetch, now), fx: new FrankfurterFxProvider(fetch), cache: new MarketDataCache(null, () => time), now, sleep: async (ms) => { sleeps.push(ms); time += ms; } });
    await service.quotes(['A', 'B', 'C', 'D', 'E', 'F']);
    // Six of eight slots used: company details (three requests) must wait for the minute to pass.
    await expect(service.fundamentals('AAPL')).rejects.toMatchObject({ code: 'plan_limited' });
    expect(sleeps).toEqual([60_000]);
    const requests = fetch.requests.length;
    await expect(service.fundamentals('AAPL')).rejects.toMatchObject({ code: 'plan_limited' });
    expect(fetch.requests.length).toBe(requests);
  });

  it('drops a value written in exponent form instead of failing the lookup', () => {
    expect(providerDecimal(1e-7)).toBeNull();
  });
});
