import { describe, expect, it } from 'vitest';
import { usageLabel } from './usageLabel.js';

describe('usageLabel', () => {
  it('shows the limit when there is one', () => expect(usageLabel({ total: 12_300, limit: 500_000 })).toBe('12k tokens today of 500k'));
  it('omits it when unlimited', () => expect(usageLabel({ total: 850, limit: 0 })).toBe('850 tokens today'));
});
