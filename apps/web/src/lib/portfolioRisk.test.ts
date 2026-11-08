import { describe, expect, it } from 'vitest';
import { portfolioRisk, type Candle } from './portfolioRisk.js';

const days = (n: number) => Array.from({ length: n }, (_, i) => `2026-01-${String(i + 1).padStart(2, '0')}`);
const series = (closes: number[]): Candle[] => closes.map((close, i) => ({ date: days(closes.length)[i]!, close }));

describe('portfolioRisk', () => {
  it('is zero risk for a flat price', () => {
    const r = portfolioRisk([{ symbol: 'A', weightValue: 100, candles: series(Array(25).fill(10)) }])!;
    expect(r.volatilityPct).toBe(0);
    expect(r.maxDrawdownPct).toBe(0);
    expect(r.var95Pct).toBe(0);
  });
  it('measures drawdown from the peak', () => {
    const closes = [...Array(21).fill(100), 50];
    const r = portfolioRisk([{ symbol: 'A', weightValue: 1, candles: series(closes) }])!;
    expect(r.maxDrawdownPct).toBeCloseTo(50);
  });
  it('weights holdings and uses only shared days', () => {
    const a = series(Array.from({ length: 30 }, (_, i) => 100 + i));
    const b = series(Array.from({ length: 25 }, (_, i) => 50 - (i % 2)));
    const r = portfolioRisk([{ symbol: 'A', weightValue: 900, candles: a }, { symbol: 'B', weightValue: 100, candles: b }])!;
    expect(r.days).toBe(25);
    expect(r.perHolding.map((p) => p.symbol)).toEqual(['A', 'B']);
  });
  it('lists holdings without enough history and returns null when none remain', () => {
    const r = portfolioRisk([{ symbol: 'A', weightValue: 1, candles: series(Array(30).fill(5)) }, { symbol: 'NEW', weightValue: 1, candles: series([1, 2]) }])!;
    expect(r.excluded).toEqual(['NEW']);
    expect(portfolioRisk([{ symbol: 'X', weightValue: 1, candles: [] }])).toBeNull();
  });
});
