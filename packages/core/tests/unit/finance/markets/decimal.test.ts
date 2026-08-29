import { describe, expect, it } from 'vitest';
import {
  convertMinorUnits,
  decimalFromProviderNumber,
  formatDecimal,
  multiplyDecimals,
  parseDecimal,
  roundToScale,
  toMinorUnits,
} from '../../../../src/services/finance/markets/decimal.js';

const quantity = (text: string) => parseDecimal(text, { maxScale: 8 });
const price = (text: string) => parseDecimal(text, { maxScale: 8 });

describe('parseDecimal', () => {
  it('keeps the written scale', () => {
    expect(parseDecimal('243.4700', { maxScale: 8 })).toEqual({ units: 2434700n, scale: 4 });
    expect(formatDecimal(parseDecimal('0.05', { maxScale: 2 }))).toBe('0.05');
    expect(formatDecimal(parseDecimal('12', { maxScale: 2 }))).toBe('12');
  });

  it('rejects signs, separators, exponents, too many decimals and zero', () => {
    for (const bad of ['-1', '1,000', '1e3', '1.123', '', '.5', '5.', 'NaN']) {
      expect(() => parseDecimal(bad, { maxScale: 2 }), bad).toThrow();
    }
    expect(() => parseDecimal('0', { maxScale: 2 })).toThrow(/greater than zero/);
    expect(parseDecimal('0', { maxScale: 2, allowZero: true }).units).toBe(0n);
  });
});

describe('money from decimals', () => {
  it('multiplies quantity by price exactly and rounds half away from zero once', () => {
    // 0.1 * 0.3 is 0.030000000000000002 in floating point; here it is exact.
    expect(toMinorUnits(multiplyDecimals(quantity('0.1'), price('0.3')))).toBe(3);
    expect(toMinorUnits(multiplyDecimals(quantity('3'), price('243.4700')))).toBe(73041);
    // 1.005 * 1 = 1.005 -> 1.01 (half away from zero), the case floats famously get wrong.
    expect(toMinorUnits(multiplyDecimals(quantity('1'), price('1.005')))).toBe(101);
    expect(toMinorUnits(multiplyDecimals(quantity('0.00000001'), price('100')))).toBe(0);
  });

  it('refuses values beyond the safe integer range', () => {
    expect(() => toMinorUnits(multiplyDecimals(quantity('999999999999999'), price('999999999999999')))).toThrow(/range/);
  });

  it('converts minor units with an exchange rate', () => {
    expect(convertMinorUnits(10000, parseDecimal('276.99', { maxScale: 10 }))).toBe(2769900);
    expect(convertMinorUnits(-12345, parseDecimal('0.91323', { maxScale: 10 }))).toBe(-11274);
    expect(convertMinorUnits(1, parseDecimal('0.5', { maxScale: 10 }))).toBe(1);
  });
});

describe('provider numbers', () => {
  it('accepts plain decimals and rounds extra digits once', () => {
    expect(decimalFromProviderNumber(276.99, 10)).toBe('276.99');
    expect(decimalFromProviderNumber('354.070007', 8)).toBe('354.070007');
    expect(decimalFromProviderNumber('1.123456789', 8)).toBe('1.12345679');
  });

  it('rejects exponents, negatives and text', () => {
    for (const bad of [1e-7, -1, 'abc', '', null, Infinity]) expect(() => decimalFromProviderNumber(bad, 8)).toThrow();
  });

  it('rounds to a larger scale without changing the value', () => {
    expect(formatDecimal(roundToScale({ units: 15n, scale: 1 }, 3))).toBe('1.500');
  });
});
