import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AlphaVantagePriceProvider } from '../../../../src/services/finance/markets/adapters/alphaVantage.js';
import { FrankfurterFxProvider } from '../../../../src/services/finance/markets/adapters/frankfurter.js';
import { TwelveDataPriceProvider } from '../../../../src/services/finance/markets/adapters/twelveData.js';
import { MarketDataCache } from '../../../../src/services/finance/markets/cache.js';
import { computeRiskMetrics } from '../../../../src/services/finance/markets/risk.js';
import { createMarketDataService } from '../../../../src/services/finance/markets/runtime.js';
import { MarketDataService } from '../../../../src/services/finance/markets/service.js';
import { valueHoldings } from '../../../../src/services/finance/markets/valuation.js';
import { applyFinanceProposal, addHolding, workspaceHoldings } from '../../../../src/services/finance/edits.js';
import { holdingFromDraft, emptyHoldingDraft } from '../../../../src/services/finance/forms.js';
import { importCashCsv } from '../../../../src/services/finance/analysis.js';
import type { FinanceHolding } from '../../../../src/types/finance.js';
import { fakeFetch, fixtures } from './fakeFetch.js';

const holding = (symbol: string, fields: Partial<FinanceHolding> = {}): FinanceHolding => ({ id: `id-${symbol}`, symbol, name: '', quantity: '1', currency: 'USD', ...fields });
const quoteFor = (url: string) => ({ body: { ...fixtures.twelveQuote, symbol: new URL(url).searchParams.get('symbol') } });

/** A clock tests can move; the service's pacing sleeps advance it instead of waiting. */
function clock(start = Date.UTC(2026, 10, 26)) {
  let time = start;
  const sleeps: number[] = [];
  return {
    now: () => new Date(time),
    advance: (ms: number) => { time += ms; },
    sleep: async (ms: number) => { sleeps.push(ms); time += ms; },
    sleeps,
  };
}

describe('review regressions', () => {
  it('values a portfolio of more than 20 holdings', async () => {
    const time = clock();
    const fetch = fakeFetch([['/quote', quoteFor]]);
    const service = new MarketDataService({ prices: new TwelveDataPriceProvider('k', fetch, time.now), fx: new FrankfurterFxProvider(fetch), cache: new MarketDataCache(null), now: time.now, sleep: time.sleep, maxPacingWaitMs: 10 * 60_000 });
    const holdings = Array.from({ length: 25 }, (_, index) => holding(`S${index}`));
    const result = await valueHoldings(service, holdings, 'USD', { now: time.now });
    expect(result.totals.valuedHoldings).toBe(25);
    // 8 a minute on the free plan: 25 symbols need three waits for a free slot.
    expect(time.sleeps).toHaveLength(3);
  });

  it('stops after about a minute of waiting and keeps what it fetched for the next refresh', async () => {
    const time = clock();
    const fetch = fakeFetch([['/quote', quoteFor]]);
    const cache = new MarketDataCache(null, () => time.now().getTime());
    const service = new MarketDataService({ prices: new TwelveDataPriceProvider('k', fetch, time.now), fx: new FrankfurterFxProvider(fetch), cache, now: time.now, sleep: time.sleep });
    const symbols = Array.from({ length: 20 }, (_, index) => `S${index}`);
    const first = await service.quotes(symbols);
    // Two minutes' worth (8 + 8) fit in one wait; the rest is reported, not waited for.
    expect(first.filter((result) => 'quote' in result)).toHaveLength(16);
    expect(first.at(-1)).toMatchObject({ error: { code: 'rate_limited', message: expect.stringMatching(/refresh again in a minute/) } });
    time.advance(60_000);
    const second = await service.quotes(symbols);
    expect(second.every((result) => 'quote' in result)).toBe(true);
    expect(fetch.requests).toHaveLength(20);
  });

  it('turns a zero price into an issue for that holding only', async () => {
    const fetch = fakeFetch([
      ['symbol=DEAD', { body: { ...fixtures.twelveQuote, symbol: 'DEAD', close: '0.00000' } }],
      ['/quote', quoteFor],
    ]);
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'k' }, fetch, new MarketDataCache(null));
    const result = await valueHoldings(service, [holding('DEAD'), holding('AAPL')], 'USD');
    expect(result.holdings[0].issue).toMatch(/not a positive number/);
    expect(result.holdings[1].marketValue).toBe(35558);
  });

  it('reports risk problems as market errors, not crashes', () => {
    const history = (closes: string[]) => ({ symbol: 'X', provider: 'twelvedata', fetchedAt: '', bars: closes.map((close, index) => ({ date: `2026-01-0${index + 1}`, close })) });
    expect(() => computeRiskMetrics(history(['1']))).toThrow(expect.objectContaining({ code: 'not_found' }));
    expect(() => computeRiskMetrics(history(['1', '0']))).toThrow(expect.objectContaining({ code: 'invalid_response' }));
  });

  it('recognises the real Alpha Vantage daily limit notice, which also mentions premium plans', async () => {
    const notice = { Information: 'Thank you for using Alpha Vantage! Our standard API rate limit is 25 requests per day. Please subscribe to any of the premium plans at https://www.alphavantage.co/premium/ to instantly remove all daily rate limits.' };
    const provider = new AlphaVantagePriceProvider('k', fakeFetch([['query', { body: notice }]]));
    await expect(provider.quote('IBM')).rejects.toMatchObject({ code: 'rate_limited' });
  });

  it('converts London prices quoted in pence to pounds exactly', async () => {
    const fetch = fakeFetch([
      ['/quote', { body: { symbol: 'VOD', currency: 'GBp', datetime: '2026-11-25', close: '70.50' } }],
      ['/time_series', { body: { meta: { currency: 'GBX' }, values: [{ datetime: '2026-11-25', close: '70.50' }, { datetime: '2026-11-24', close: '69' }] } }],
    ]);
    const provider = new TwelveDataPriceProvider('k', fetch);
    expect(await provider.quote('VOD')).toMatchObject({ price: '0.7050', currency: 'GBP' });
    const history = await provider.dailyHistory('VOD', 2);
    expect(history).toMatchObject({ currency: 'GBP', bars: [{ close: '0.69' }, { close: '0.7050' }] });
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'k' }, fetch, new MarketDataCache(null));
    const result = await valueHoldings(service, [holding('VOD', { quantity: '100', currency: 'GBP' })], 'GBP');
    expect(result.holdings[0].marketValue).toBe(7050);
  });

  it('asks for fresh prices on Refresh but still protects the daily allowance', async () => {
    const time = clock();
    const fetch = fakeFetch([['/quote', quoteFor]]);
    const service = new MarketDataService({ prices: new TwelveDataPriceProvider('k', fetch, time.now), fx: new FrankfurterFxProvider(fetch), cache: new MarketDataCache(null, () => time.now().getTime()), now: time.now });
    await valueHoldings(service, [holding('AAPL')], 'USD');
    time.advance(30_000);
    await valueHoldings(service, [holding('AAPL')], 'USD', { fresh: true });
    expect(fetch.requests).toHaveLength(1);
    time.advance(60_000);
    await valueHoldings(service, [holding('AAPL')], 'USD');
    expect(fetch.requests).toHaveLength(1);
    await valueHoldings(service, [holding('AAPL')], 'USD', { fresh: true });
    expect(fetch.requests).toHaveLength(2);
  });

  it('does not answer a new API key from failures remembered for the old one', async () => {
    const cache = new MarketDataCache(null);
    const plan = (key: string, reply: { body: unknown }) => createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: key }, fakeFetch([['/quote', reply]]), cache);
    await expect(plan('free-key', { body: { code: 400, status: 'error' } }).quote('LSE:VOD')).rejects.toMatchObject({ code: 'not_found' });
    await expect(plan('paid-key', { body: { ...fixtures.twelveQuote, symbol: 'LSE:VOD' } }).quote('LSE:VOD')).resolves.toMatchObject({ price: '355.57999' });
  });

  it('writes the cache once for many updates, and ignores malformed entries on load', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-market-cache-batch-'));
    try {
      const file = path.join(dir, 'cache.json');
      const cache = new MarketDataCache(file);
      for (let index = 0; index < 20; index++) cache.set(`k${index}`, { index });
      expect(fs.existsSync(file)).toBe(false);
      cache.flush();
      fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), bad: { storedAt: 1, value: 'text' } }));
      const reloaded = new MarketDataCache(file);
      expect(reloaded.get('k19')).toMatchObject({ value: { index: 19 } });
      expect(reloaded.get('bad')).toBeUndefined();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('refuses an announced oversized response before reading it', async () => {
    let read = false;
    const fetch = async () => ({ ok: true, status: 200, headers: { get: () => '50000000' }, text: async () => { read = true; return '{}'; } });
    await expect(new TwelveDataPriceProvider('k', fetch).quote('AAPL')).rejects.toMatchObject({ code: 'invalid_response' });
    expect(read).toBe(false);
  });

  it('requires an explicit trading currency for a new holding', () => {
    expect(() => holdingFromDraft({ ...emptyHoldingDraft(), symbol: 'AAPL', quantity: '1' })).toThrow(/Choose the currency/);
  });

  it('refuses a holding proposal that does not say which holding it was based on', () => {
    const draft = addHolding({ name: 'B', source: 's', budgets: [], scenarios: [], data: importCashCsv('date,description,category,type,amount,currency\n2026-01-01,C,S,income,10,USD') }, { symbol: 'AAPL', name: '', quantity: '1', currency: 'USD' });
    const [target] = workspaceHoldings(draft);
    const base = { id: 'p', description: '', status: 'pending' as const, createdAt: '', holdingId: target.id };
    expect(() => applyFinanceProposal(draft, { ...base, type: 'remove_holding' })).toThrow(/which holding/);
    expect(() => applyFinanceProposal(draft, { ...base, type: 'update_holding', holding: { symbol: 'AAPL', name: '', quantity: '2', currency: 'USD' } })).toThrow(/which holding/);
  });
});
