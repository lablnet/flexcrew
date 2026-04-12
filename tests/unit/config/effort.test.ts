import { describe, it, expect } from 'vitest';
import { effortToTemperature } from '../../../src/config/effort.js';

describe('effortToTemperature', () => {
  it('maps effort levels to temperatures', () => {
    expect(effortToTemperature('low')).toBe(0.1);
    expect(effortToTemperature('medium')).toBe(0.3);
    expect(effortToTemperature('high')).toBe(0.6);
  });

  it('is case-insensitive', () => {
    expect(effortToTemperature('LOW')).toBe(0.1);
    expect(effortToTemperature('High')).toBe(0.6);
  });

  it('returns undefined for unknown or missing effort', () => {
    expect(effortToTemperature('turbo')).toBeUndefined();
    expect(effortToTemperature(undefined)).toBeUndefined();
    expect(effortToTemperature('')).toBeUndefined();
  });
});