import { describe, expect, it } from 'vitest';
import { matchesCron } from '../../src/apps/schedules/service/cronMatch.js';

describe('matchesCron', () => {
  it('matches wildcard, step, range, and list fields in UTC', () => {
    const mon9am = new Date('2026-12-07T09:00:00Z'); // Monday (dow=1)
    expect(matchesCron('* * * * *', mon9am)).toBe(true);
    expect(matchesCron('0 9 * * 1-5', mon9am)).toBe(true);
    expect(matchesCron('*/15 9 * * 1,3,5', mon9am)).toBe(true);
    expect(matchesCron('5 9 * * 1-5', mon9am)).toBe(false);
    expect(matchesCron('0 9 * * 0,6', mon9am)).toBe(false);
    expect(matchesCron('invalid', mon9am)).toBe(false);
  });
});
