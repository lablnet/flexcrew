import { describe, expect, it } from 'vitest';
import { computePortfolio, convertToBase } from './portfolioTotals.js';

const h = (id: string, currency: string, shares = 10, price = 20, avgCost = 10) => ({ id, currency, shares, price, avgCost });

describe('portfolio totals', () => {
  it('base currency needs no rates', () => {
    const r = computePortfolio([h('a', 'USD')], 'USD', null);
    expect(r.totals).toEqual({ value: 200, cost: 100, gain: 100, gainPct: 100 });
    expect(r.notConverted).toEqual([]);
  });
  it('converts with a known rate', () => {
    expect(convertToBase(92, 'EUR', 'USD', { EUR: 0.92 })).toBeCloseTo(100);
  });
  it('excludes holdings with no rate and lists them', () => {
    const r = computePortfolio([h('a', 'USD'), h('b', 'JPY')], 'USD', { EUR: 0.9 });
    expect(r.totals.value).toBe(200);
    expect(r.notConverted.map((x) => x.id)).toEqual(['b']);
    expect(r.rows[1].valueBase).toBeNull();
  });
  it('excludes every foreign holding while rates are null', () => {
    const r = computePortfolio([h('a', 'EUR'), h('b', 'USD')], 'USD', null);
    expect(r.notConverted.map((x) => x.id)).toEqual(['a']);
    expect(r.totals.value).toBe(200);
  });
  it('rejects non-positive rates', () => {
    expect(convertToBase(1, 'EUR', 'USD', { EUR: 0 })).toBeNull();
  });
});
