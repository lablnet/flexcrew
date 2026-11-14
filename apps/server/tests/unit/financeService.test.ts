import { describe, expect, it } from 'vitest';
import { fetchFxRates, quoteCurrency, refreshPrices } from '../../src/apps/finance/service/financeService.js';

const csv = 'Date,Open,High,Low,Close,Volume\n2026-01-01,1,1,1,10,1\n2026-01-02,1,1,1,12.5,1\n';

describe('fetchFxRates', () => {
  it('returns upstream rates with the base set to 1', async () => {
    const f = (async () => new Response(JSON.stringify({ date: '2026-01-02', rates: { EUR: 0.9 } }))) as typeof fetch;
    expect(await fetchFxRates(f, 'USD')).toEqual({ base: 'USD', date: '2026-01-02', rates: { EUR: 0.9, USD: 1 } });
  });
  it('is a 502 on any upstream failure, never made-up rates', async () => {
    for (const f of [(async () => new Response('x', { status: 500 })) as typeof fetch, (async () => { throw new Error('down'); }) as typeof fetch]) {
      await expect(fetchFxRates(f, 'EUR')).rejects.toMatchObject({ statusCode: 502, code: 'fx_unavailable' });
    }
  });
});

describe('quoteCurrency', () => {
  it('knows only what the suffix says', () => {
    expect(quoteCurrency('AAPL')).toBe('USD');
    expect(quoteCurrency('sap.de')).toBe('EUR');
    expect(quoteCurrency('vod.uk')).toBeNull();
    expect(quoteCurrency('^spx')).toBeNull();
  });
});

describe('refreshPrices', () => {
  it('updates only matching currencies and lists the rest as missing', async () => {
    const set: Array<[string, number]> = [];
    const store = {
      holdings: async () => [{ id: '1', symbol: 'AAPL', currency: 'USD' }, { id: '2', symbol: 'MSFT', currency: 'EUR' }, { id: '3', symbol: 'ZZZ', currency: 'USD' }],
      setPrice: async (_u: string, id: string, price: number) => { set.push([id, price]); },
    };
    const f = (async (url: string) => (String(url).includes('zzz') ? new Response('No data') : new Response(csv))) as unknown as typeof fetch;
    expect(await refreshPrices(store, f, 'u')).toEqual(['MSFT', 'ZZZ']);
    expect(set).toEqual([['1', 12.5]]);
  });
  it('runs at most 5 lookups at once', async () => {
    let live = 0; let peak = 0;
    const store = { holdings: async () => Array.from({ length: 20 }, (_, i) => ({ id: String(i), symbol: 'AAPL', currency: 'USD' })), setPrice: async () => undefined };
    const f = (async () => { live += 1; peak = Math.max(peak, live); await new Promise((r) => setTimeout(r, 2)); live -= 1; return new Response(csv); }) as unknown as typeof fetch;
    await refreshPrices(store, f, 'u');
    expect(peak).toBeLessThanOrEqual(5);
  });
});
