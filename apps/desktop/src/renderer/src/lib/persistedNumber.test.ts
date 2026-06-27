import { describe, it, expect, beforeEach } from 'vitest';
import { readStoredNumber } from './persistedNumber.js';

describe('readStoredNumber', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    (globalThis as any).window = { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } };
  });
  it('returns fallback when no key, missing or corrupt', () => {
    expect(readStoredNumber(undefined, 5, 1, 10)).toBe(5);
    expect(readStoredNumber('x', 5, 1, 10)).toBe(5);
    window.localStorage.setItem('x', 'abc');
    expect(readStoredNumber('x', 5, 1, 10)).toBe(5);
  });
  it('clamps stored values to the allowed range', () => {
    window.localStorage.setItem('x', '999');
    expect(readStoredNumber('x', 5, 1, 10)).toBe(10);
    window.localStorage.setItem('x', '-4');
    expect(readStoredNumber('x', 5, 1, 10)).toBe(1);
  });
});
