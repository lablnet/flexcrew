import { describe, it, expect } from 'vitest';
import { estimateTokens } from '../../../src/utils/tokens.js';

describe('estimateTokens', () => {
  it('returns 0 for empty input', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens(null)).toBe(0);
    expect(estimateTokens(undefined)).toBe(0);
  });

  it('returns a positive count for non-empty text', () => {
    const count = estimateTokens('hello world');
    expect(count).toBeGreaterThan(0);
  });

  it('scales with text length', () => {
    const short = estimateTokens('abc');
    const long = estimateTokens('abc '.repeat(100));
    expect(long).toBeGreaterThan(short);
  });
});