import { describe, expect, it } from 'vitest';
import { applyShock, concentration } from './financeScenarios.js';

const book = [
  { symbol: 'AAA', currency: 'USD', valueBase: 600 },
  { symbol: 'BBB', currency: 'EUR', valueBase: 300 },
  { symbol: 'CCC', currency: 'EUR', valueBase: 100 },
];

describe('applyShock', () => {
  it('moves everything', () => expect(applyShock(book, -10)).toMatchObject({ before: 1000, after: 900, change: -100, changePct: -10 }));
  it('moves only one currency', () => expect(applyShock(book, -50, { currency: 'EUR' })).toMatchObject({ after: 800, changePct: -20 }));
  it('moves only one symbol', () => expect(applyShock(book, 100, { symbol: 'CCC' }).after).toBe(1100));
  it('handles an empty book', () => expect(applyShock([], 10)).toEqual({ before: 0, after: 0, change: 0, changePct: 0 }));
});

describe('concentration', () => {
  it('finds the largest position and the index', () => {
    const c = concentration(book);
    expect(c.topSymbol).toBe('AAA');
    expect(c.topWeight).toBeCloseTo(60);
    expect(c.hhi).toBeCloseTo(3600 + 900 + 100);
    expect(c.level).toBe('concentrated');
    expect(c.byCurrency.map((x) => x.currency)).toEqual(['USD', 'EUR'].sort((a, b) => (a === 'USD' ? -1 : 1)));
  });
  it('calls an even book diversified', () => expect(concentration(Array.from({ length: 10 }, (_, i) => ({ symbol: `S${i}`, currency: 'USD', valueBase: 10 }))).level).toBe('diversified'));
  it('handles nothing', () => expect(concentration([])).toMatchObject({ topSymbol: null, hhi: 0 }));
});
