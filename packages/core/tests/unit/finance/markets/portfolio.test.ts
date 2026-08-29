import { describe, expect, it } from 'vitest';
import { MarketDataCache } from '../../../../src/services/finance/markets/cache.js';
import { createMarketDataService } from '../../../../src/services/finance/markets/runtime.js';
import { percentOf, valuePortfolio, type PortfolioInputs } from '../../../../src/services/finance/markets/portfolio.js';
import { computeRiskMetrics } from '../../../../src/services/finance/markets/risk.js';
import { valueHoldings } from '../../../../src/services/finance/markets/valuation.js';
import type { FinanceHolding } from '../../../../src/types/finance.js';
import type { MarketQuote } from '../../../../src/types/financeMarkets.js';
import { fakeFetch, fixtures } from './fakeFetch.js';

const holding = (fields: Partial<FinanceHolding> & Pick<FinanceHolding, 'symbol'>): FinanceHolding => ({
  id: `id-${fields.symbol}`, name: '', quantity: '1', currency: 'USD', ...fields,
});
const quote = (symbol: string, price: string, currency?: string): { value: MarketQuote } => ({
  value: { symbol, price, currency, asOf: '2026-11-25', provider: 'twelvedata', fetchedAt: '2026-11-26T00:00:00.000Z' },
});
const inputs = (fields: Partial<PortfolioInputs>): PortfolioInputs => ({
  holdings: [], baseCurrency: 'USD', quotes: {}, rates: {}, priceProvider: 'Twelve Data', fxProvider: 'Frankfurter', valuedAt: '2026-11-26T00:00:00.000Z', ...fields,
});

describe('valuePortfolio', () => {
  it('values holdings exactly, with gains and weights', () => {
    const result = valuePortfolio(inputs({
      holdings: [holding({ symbol: 'AAPL', quantity: '10', costBasis: 300000 }), holding({ symbol: 'IBM', quantity: '0.5' })],
      quotes: { AAPL: quote('AAPL', '355.57999', 'USD'), IBM: quote('IBM', '243.47') },
    }));
    const [aapl, ibm] = result.holdings;
    expect(aapl).toMatchObject({ marketValue: 355580, unrealizedGain: 55580, unrealizedGainPercent: 18.53, baseValue: 355580, fxRate: '1' });
    expect(ibm).toMatchObject({ marketValue: 12174, costBasis: null, unrealizedGain: null, baseValue: 12174 });
    expect(aapl.weightPercent! + ibm.weightPercent!).toBeCloseTo(100, 1);
    expect(result.totals).toEqual({ marketValue: 367754, costBasis: 300000, unrealizedGain: 55580, valuedHoldings: 2, unvaluedHoldings: 0, holdingsWithoutCost: 1 });
    expect(result.notes.join(' ')).toMatch(/does not report a currency/);
    expect(result.notes.join(' ')).toMatch(/without a cost basis/);
  });

  it('converts foreign holdings with the cited rate and excludes ones it cannot value', () => {
    const result = valuePortfolio(inputs({
      baseCurrency: 'PKR',
      holdings: [
        holding({ symbol: 'AAPL', quantity: '2', costBasis: 60000 }),
        holding({ symbol: 'VOD', currency: 'GBP' }),
        holding({ symbol: 'NOPE' }),
        holding({ symbol: 'SAP', currency: 'EUR' }),
      ],
      quotes: { AAPL: quote('AAPL', '100', 'USD'), VOD: quote('VOD', '70', 'GBP'), NOPE: { error: 'Twelve Data does not recognise NOPE.' }, SAP: quote('SAP', '200', 'USD') },
      rates: { USD: { value: { base: 'USD', quote: 'PKR', rate: '276.99', date: '2026-11-26', provider: 'frankfurter', fetchedAt: '' } }, GBP: { error: 'Frankfurter is down.' } },
    }));
    const [aapl, vod, nope, sap] = result.holdings;
    expect(aapl).toMatchObject({ marketValue: 20000, baseValue: 5539800, fxRate: '276.99', fxDate: '2026-11-26' });
    expect(vod).toMatchObject({ marketValue: 7000, baseValue: null, issue: expect.stringMatching(/GBP to PKR.*Frankfurter is down/) });
    expect(nope).toMatchObject({ marketValue: null, issue: 'Twelve Data does not recognise NOPE.' });
    expect(sap).toMatchObject({ marketValue: null, issue: expect.stringMatching(/prices SAP in USD/) });
    // Cost 600.00 USD at 276.99 = 166,194.00 PKR.
    expect(result.totals).toMatchObject({ marketValue: 5539800, costBasis: 16619400, unrealizedGain: 5539800 - 16619400, valuedHoldings: 1, unvaluedHoldings: 3 });
    expect(aapl.weightPercent).toBe(100);
    expect(result.notes.join(' ')).toMatch(/exclude currency movements/);
  });

  it('handles an empty portfolio', () => {
    expect(valuePortfolio(inputs({})).totals.marketValue).toBe(0);
    expect(percentOf(1, 0)).toBeNull();
  });
});

describe('valueHoldings', () => {
  it('fetches one quote per symbol and one rate per foreign currency', async () => {
    const fetch = fakeFetch([
      ['/quote', { body: fixtures.twelveQuote }],
      ['/v2/rates', { body: fixtures.frankfurterRates }],
    ]);
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'k' }, fetch, new MarketDataCache(null));
    const result = await valueHoldings(service, [holding({ symbol: 'AAPL', quantity: '1' })], 'PKR', { now: () => new Date('2026-11-26T00:00:00Z') });
    expect(result.holdings[0]).toMatchObject({ marketValue: 35558, baseValue: 9849210, fxRate: '276.99' });
    expect(result).toMatchObject({ priceProvider: 'Twelve Data', fxProvider: 'Frankfurter', valuedAt: '2026-11-26T00:00:00.000Z' });
    expect(fetch.requests.map((request) => new URL(request.url).pathname)).toEqual(['/quote', '/v2/rates']);
  });

  it('reports a missing price provider per holding instead of failing', async () => {
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'none' } }, fakeFetch([]), new MarketDataCache(null));
    const result = await valueHoldings(service, [holding({ symbol: 'AAPL' })], 'USD');
    expect(result.holdings[0].issue).toMatch(/No price provider/);
    expect(result.totals.unvaluedHoldings).toBe(1);
  });
});

describe('computeRiskMetrics', () => {
  const history = (closes: string[]) => ({
    symbol: 'TEST', provider: 'twelvedata', fetchedAt: '',
    bars: closes.map((close, index) => ({ date: `2026-01-${String(index + 1).padStart(2, '0')}`, close })),
  });

  it('measures return and the largest fall with its dates', () => {
    const metrics = computeRiskMetrics(history(['100', '120', '90', '110']));
    expect(metrics).toMatchObject({ observations: 4, periodReturnPercent: 10, maxDrawdownPercent: 25, drawdownPeak: '2026-01-02', drawdownTrough: '2026-01-03', annualizedVolatilityPercent: null });
    expect(metrics.notes.join(' ')).toMatch(/at least 21/);
  });

  it('annualizes the volatility of daily returns once there are enough prices', () => {
    // Alternating +1% / -1% moves: sample stdev ~1.0%, annualized ~15.9%.
    const closes = ['100'];
    for (let index = 1; index <= 30; index++) closes.push(String(Number(closes.at(-1)) * (index % 2 ? 1.01 : 0.99)));
    const metrics = computeRiskMetrics(history(closes.map((value) => Number(value).toFixed(6))));
    expect(metrics.annualizedVolatilityPercent).toBeGreaterThan(15.5);
    expect(metrics.annualizedVolatilityPercent).toBeLessThan(16.5);
  });

  it('reports no drawdown when prices only rise and needs two prices', () => {
    expect(computeRiskMetrics(history(['1', '2', '3'])).maxDrawdownPercent).toBe(0);
    expect(() => computeRiskMetrics(history(['1']))).toThrow(/two daily prices/);
  });
});
