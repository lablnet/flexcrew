import { describe, it, expect } from 'vitest';
import { bucketLabel, groupByDate } from './sessionGroups.js';

const now = new Date(2026, 10, 18, 15, 0); // 18 Nov 2026, local
const at = (daysAgo: number, hour = 9) => new Date(2026, 10, 18 - daysAgo, hour).toISOString();

describe('session date groups', () => {
  it('buckets by calendar day', () => {
    expect(bucketLabel(at(0, 1), now)).toBe('Today');
    expect(bucketLabel(at(1, 23), now)).toBe('Yesterday');
    expect(bucketLabel(at(5), now)).toBe('Previous 7 days');
    expect(bucketLabel(at(20), now)).toBe('Previous 30 days');
    expect(bucketLabel(at(90), now)).toBe('Older');
    expect(bucketLabel('garbage', now)).toBe('Older');
  });
  it('orders groups and sorts newest first, omitting empty groups', () => {
    const groups = groupByDate([{ updatedAt: at(40) }, { updatedAt: at(0, 8) }, { updatedAt: at(0, 12) }], now);
    expect(groups.map(g => g.label)).toEqual(['Today', 'Older']);
    expect(groups[0]!.items[0]!.updatedAt).toBe(at(0, 12));
  });
});
