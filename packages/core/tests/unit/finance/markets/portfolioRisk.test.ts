import { describe, expect, it } from 'vitest';
import { MarketDataCache } from '../../../../src/services/finance/markets/cache.js';
import { computePortfolioRisk, correlation, type PortfolioRiskInputs } from '../../../../src/services/finance/markets/portfolioRisk.js';
import { createMarketDataService } from '../../../../src/services/finance/markets/runtime.js';
import { measurePortfolioRisk } from '../../../../src/services/finance/markets/valuation.js';
import type { FinanceHolding } from '../../../../src/types/finance.js';
import type { PriceHistory } from '../../../../src/types/financeMarkets.js';
import { fakeFetch } from './fakeFetch.js';

const holding = (symbol: string, fields: Partial<FinanceHolding> = {}): FinanceHolding => ({ id: symbol, symbol, name: '', quantity: '1', currency: 'USD', ...fields });
const history = (symbol: string, closes: string[], currency = 'USD', startDay = 1): { value: PriceHistory } => ({
  value: { symbol, currency, provider: 'twelvedata', fetchedAt: '', bars: closes.map((close, index) => ({ date: `2026-01-${String(startDay + index).padStart(2, '0')}`, close })) },
});
const inputs = (fields: Partial<PortfolioRiskInputs>): PortfolioRiskInputs => ({ holdings: [], baseCurrency: 'USD', histories: {}, rates: {}, priceProvider: 'Twelve Data', fxProvider: 'Frankfurter', ...fields });

describe('computePortfolioRisk', () => {
  it('replays today’s holdings over past closes in exact money and measures the portfolio', () => {
    const risk = computePortfolioRisk(inputs({
      holdings: [holding('A', { quantity: '2' }), holding('B', { quantity: '0.5' })],
      histories: { A: history('A', ['10', '12', '9', '11']), B: history('B', ['100', '100', '110', '120']) },
    }));
    // Day values: A×2 + B×0.5 → 70, 74, 73, 82 (in dollars).
    expect(risk.valueHistory.map((point) => point.value)).toEqual([7000, 7400, 7300, 8200]);
    expect(risk).toMatchObject({ from: '2026-01-01', to: '2026-01-04', observations: 4, periodReturnPercent: 17.14, maxDrawdownPercent: 1.35, drawdownPeak: '2026-01-02', drawdownTrough: '2026-01-03' });
    expect(risk.holdings).toEqual([
      { symbol: 'A', weightPercent: 26.83, periodReturnPercent: 10, annualizedVolatilityPercent: null },
      { symbol: 'B', weightPercent: 73.17, periodReturnPercent: 20, annualizedVolatilityPercent: null },
    ]);
    expect(risk.correlations.symbols).toEqual(['A', 'B']);
    expect(risk.correlations.matrix[0][0]).toBe(1);
    expect(risk.correlations.matrix[0][1]).toBe(risk.correlations.matrix[1][0]);
    expect(risk.notes[0]).toMatch(/not your actual past performance/);
  });

  it('uses only the days every holding traded and converts foreign holdings at the cited rate', () => {
    const risk = computePortfolioRisk(inputs({
      baseCurrency: 'PKR',
      holdings: [holding('A'), holding('V', { currency: 'GBP' })],
      histories: { A: history('A', ['10', '11', '12']), V: history('V', ['1', '1', '1'], 'GBP', 2) },
      rates: { USD: { value: { base: 'USD', quote: 'PKR', rate: '277', date: '', provider: 'frankfurter', fetchedAt: '' } }, GBP: { value: { base: 'GBP', quote: 'PKR', rate: '371.5', date: '', provider: 'frankfurter', fetchedAt: '' } } },
    }));
    expect(risk.valueHistory).toEqual([{ date: '2026-01-02', value: 304700 + 37150 }, { date: '2026-01-03', value: 332400 + 37150 }]);
    expect(risk.notes.join(' ')).toMatch(/latest exchange rate/);
  });

  it('lists holdings it cannot measure instead of counting them as zero', () => {
    const risk = computePortfolioRisk(inputs({
      holdings: [holding('A'), holding('NOPE'), holding('LON', { currency: 'GBP' }), holding('MIS', { currency: 'EUR' })],
      histories: { A: history('A', ['1', '2']), NOPE: { error: 'Twelve Data does not recognise NOPE.' }, LON: history('LON', ['1', '2'], 'USD'), MIS: history('MIS', ['1', '2'], 'EUR') },
      rates: { EUR: { error: 'Frankfurter is down.' } },
    }));
    expect(risk.excluded.map((entry) => entry.symbol)).toEqual(['NOPE', 'LON', 'MIS']);
    expect(risk.excluded[2].reason).toMatch(/EUR to USD.*Frankfurter is down/);
    expect(risk.holdings.map((entry) => entry.symbol)).toEqual(['A']);
  });

  it('refuses when nothing can be measured or the histories do not overlap', () => {
    expect(() => computePortfolioRisk(inputs({ holdings: [holding('X')], histories: { X: { error: 'gone' } } }))).toThrow(expect.objectContaining({ code: 'not_found' }));
    expect(() => computePortfolioRisk(inputs({ holdings: [holding('A'), holding('B')], histories: { A: history('A', ['1', '2']), B: history('B', ['1', '2'], 'USD', 10) } }))).toThrow(/share enough trading days/);
  });
});

describe('correlation', () => {
  it('is 1 for moves in step, -1 for opposite moves and null without movement', () => {
    expect(correlation([0.01, 0.02, -0.01], [0.02, 0.04, -0.02])).toBe(1);
    expect(correlation([0.01, 0.02, -0.01], [-0.01, -0.02, 0.01])).toBe(-1);
    expect(correlation([0, 0, 0], [0.01, 0.02, 0.03])).toBeNull();
  });
});

describe('measurePortfolioRisk', () => {
  it('fetches one history per holding and measures them together', async () => {
    const values = (symbol: string) => ({ meta: { currency: 'USD' }, values: [{ datetime: '2026-01-02', close: symbol === 'A' ? '11' : '20' }, { datetime: '2026-01-01', close: symbol === 'A' ? '10' : '20' }] });
    const fetch = fakeFetch([['/time_series', (url) => ({ body: values(new URL(url).searchParams.get('symbol')!) })]]);
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'twelvedata' }, apiKey: 'k' }, fetch, new MarketDataCache(null));
    const risk = await measurePortfolioRisk(service, [holding('A'), holding('B')], 'USD', 2);
    expect(risk.valueHistory.map((point) => point.value)).toEqual([3000, 3100]);
    expect(fetch.requests).toHaveLength(2);
  });
});

describe('portfolio risk review fixes', () => {
  it('says when one holding shortens the period, and when prices have no reported currency', () => {
    const long = Array.from({ length: 20 }, (_, index) => String(10 + index));
    const risk = computePortfolioRisk(inputs({
      holdings: [holding('A'), holding('NEW')],
      histories: { A: history('A', long), NEW: { value: { ...history('NEW', ['5', '6', '7'], 'USD', 18).value, currency: undefined } } },
    }));
    expect(risk.observations).toBe(3);
    expect(risk.notes.join(' ')).toMatch(/Measured over 3 trading days.*NEW has the shortest price history \(3 days\)/);
    expect(risk.notes.join(' ')).toMatch(/does not report a currency/);
  });
});
