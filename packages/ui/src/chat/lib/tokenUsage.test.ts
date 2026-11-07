import { describe, expect, it } from 'vitest';
import { formatTokenUsage } from './tokenUsage.js';

describe('formatTokenUsage', () => {
  it('shortens thousands', () => expect(formatTokenUsage({ input: 1234, output: 340 })).toBe('1.2k in · 340 out'));
  it('drops decimals from 10k up', () => expect(formatTokenUsage({ input: 12_400, output: 5 })).toBe('12k in · 5 out'));
  it('is null without numbers', () => {
    expect(formatTokenUsage()).toBeNull();
    expect(formatTokenUsage({ input: 0, output: 0 })).toBeNull();
  });
});
