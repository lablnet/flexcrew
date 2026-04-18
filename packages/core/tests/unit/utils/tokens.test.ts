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

  it('coerces non-string input via String()', () => {
    expect(estimateTokens(12345 as unknown as string)).toBeGreaterThan(0);
  });

  it('uses model hint without throwing', () => {
    expect(estimateTokens('hello world', 'gpt-4o')).toBeGreaterThan(0);
    expect(estimateTokens('hello world', 'claude-3-5-sonnet')).toBeGreaterThan(0);
    expect(estimateTokens('hello world', 'unknown-model')).toBeGreaterThan(0);
  });

  it('estimates more tokens for longer code blocks', () => {
    const code = Array.from({ length: 50 }, (_, i) => `function fn${i}() { return ${i}; }`).join('\n');
    const count = estimateTokens(code, 'openai:gpt-4');
    expect(count).toBeGreaterThan(50);
  });
});