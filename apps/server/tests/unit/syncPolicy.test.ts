import { describe, expect, it } from 'vitest';
import { clampCreatedAt, continuesFrom, leaseDecision, leaseHeldBy } from '../../src/apps/sync/service/syncPolicy.js';

const now = new Date('2026-12-05T12:00:00Z');
const later = new Date('2026-12-05T12:04:00Z');
const past = new Date('2026-12-05T11:00:00Z');

describe('sync lease', () => {
  it('grants a free, expired or own lease', () => {
    expect(leaseDecision({ owner: null, until: null }, 'a', now, false)).toBe('grant');
    expect(leaseDecision({ owner: 'b', until: past }, 'a', now, false)).toBe('grant');
    expect(leaseDecision({ owner: 'a', until: later }, 'a', now, false)).toBe('grant');
  });
  it('holds another device\'s live lease unless the user takes over', () => {
    expect(leaseDecision({ owner: 'b', until: later }, 'a', now, false)).toBe('held');
    expect(leaseDecision({ owner: 'b', until: later }, 'a', now, true)).toBe('grant');
  });
  it('only the owner with a live lease may write', () => {
    expect(leaseHeldBy({ owner: 'a', until: later }, 'a', now)).toBe(true);
    expect(leaseHeldBy({ owner: 'a', until: past }, 'a', now)).toBe(false);
    expect(leaseHeldBy({ owner: 'b', until: later }, 'a', now)).toBe(false);
  });
});

describe('sync helpers', () => {
  it('never trusts a time in the future', () => {
    expect(clampCreatedAt('2030-01-01T00:00:00Z', now)).toEqual(now);
    expect(clampCreatedAt('garbage', now)).toEqual(now);
    expect(clampCreatedAt('2026-12-01T00:00:00Z', now).toISOString()).toBe('2026-12-01T00:00:00.000Z');
  });
  it('requires a batch to continue from the tail', () => {
    expect(continuesFrom(null, null)).toBe(true);
    expect(continuesFrom('x', 'x')).toBe(true);
    expect(continuesFrom('x', 'y')).toBe(false);
    expect(continuesFrom(null, 'y')).toBe(false);
  });
});
