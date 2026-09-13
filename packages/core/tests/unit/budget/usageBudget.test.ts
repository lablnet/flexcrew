import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  BudgetGate, ZERO_USAGE, allowanceAfterResume, describeBudgetBreach, findBudgetBreach, formatUsage, raisedLimit,
  type BudgetBreach, type UsageLimits, type UsageTotals,
} from '../../../src/services/budget/usageBudget.js';
import { DailyUsageStore, dayKey } from '../../../src/services/budget/dailyUsageStore.js';

const usage = (tokens: number, usd = 0): UsageTotals => ({ tokens, usd });
const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

describe('budget rules', () => {
  it('has no limits by default and treats 0, null and bad values as no limit', () => {
    expect(findBudgetBreach({}, usage(10_000_000, 999), usage(10_000_000, 999))).toBeNull();
    expect(findBudgetBreach({ sessionTokens: 0, sessionUsd: null, dayTokens: -5, dayUsd: NaN }, usage(1e9, 1e6), usage(1e9, 1e6))).toBeNull();
  });

  it('finds the reached limit, per chat and per day, in tokens and cost', () => {
    expect(findBudgetBreach({ sessionTokens: 1000 }, usage(999), ZERO_USAGE)).toBeNull();
    expect(findBudgetBreach({ sessionTokens: 1000 }, usage(1000), ZERO_USAGE)).toMatchObject({ key: 'sessionTokens', period: 'session', unit: 'tokens', limit: 1000, used: 1000 });
    expect(findBudgetBreach({ sessionUsd: 2 }, usage(5, 2.5), ZERO_USAGE)).toMatchObject({ key: 'sessionUsd', unit: 'usd' });
    expect(findBudgetBreach({ dayTokens: 5000 }, usage(10), usage(6000))).toMatchObject({ key: 'dayTokens', period: 'day', used: 6000 });
    expect(findBudgetBreach({ dayUsd: 10 }, usage(10), usage(1, 10))).toMatchObject({ key: 'dayUsd' });
    // The chat's own limit is reported before the day's.
    expect(findBudgetBreach({ sessionTokens: 10, dayTokens: 10 }, usage(50), usage(50))!.key).toBe('sessionTokens');
  });

  it('Resume grants one more limit of room, enough to clear the pause', () => {
    const breach = findBudgetBreach({ sessionTokens: 1000 }, usage(1200), ZERO_USAGE)!;
    const once = allowanceAfterResume({}, breach);
    expect(once).toEqual({ sessionTokens: 1000 });
    expect(findBudgetBreach({ sessionTokens: 1000 }, usage(1200), ZERO_USAGE, once)).toBeNull();
    expect(findBudgetBreach({ sessionTokens: 1000 }, usage(2000), ZERO_USAGE, once)).not.toBeNull();
    // Far past the limit: enough room to continue, still bounded.
    const far = allowanceAfterResume({}, { ...breach, used: 3500 });
    expect(far).toEqual({ sessionTokens: 3000 });
    expect(findBudgetBreach({ sessionTokens: 1000 }, usage(3500), ZERO_USAGE, far)).toBeNull();
  });

  it('Raise limit doubles the limit until it is above what was used', () => {
    const breach = (limit: number, used: number, unit: 'tokens' | 'usd' = 'tokens'): BudgetBreach => ({ key: 'sessionTokens', period: 'session', unit, limit, used });
    expect(raisedLimit(breach(1000, 1000))).toBe(2000);
    expect(raisedLimit(breach(1000, 1999))).toBe(2000);
    expect(raisedLimit(breach(1000, 5000))).toBe(8000);
    expect(raisedLimit(breach(2.5, 2.6, 'usd'))).toBe(5);
    expect(raisedLimit(breach(0.01, 0.02, 'usd'))).toBe(0.04);
  });

  it('describes limits and usage in plain words', () => {
    expect(describeBudgetBreach({ key: 'sessionTokens', period: 'session', unit: 'tokens', limit: 200000, used: 200100 })).toBe('This chat reached its limit of 200,000 tokens. It is paused before the next step.');
    expect(describeBudgetBreach({ key: 'dayUsd', period: 'day', unit: 'usd', limit: 5, used: 5.2 })).toBe('Today\'s limit of $5.00 is reached. This chat is paused before the next step.');
    expect(formatUsage(usage(12345, 0.456))).toBe('12,345 tokens · about $0.46');
  });
});

describe('BudgetGate', () => {
  function gate(limits: UsageLimits) {
    const state = { limits, session: usage(0), day: usage(0), changes: [] as Array<BudgetBreach | null> };
    const instance = new BudgetGate({ limits: () => state.limits, sessionUsage: () => state.session, dayUsage: () => state.day, onChange: paused => state.changes.push(paused) });
    return { instance, state };
  }

  it('lets calls through while within the limits', async () => {
    const { instance, state } = gate({ sessionTokens: 1000 });
    state.session = usage(500);
    await instance.beforeModelCall();
    expect(instance.paused).toBeNull();
    expect(state.changes).toEqual([]);
  });

  it('holds the chat at the limit until Resume, then holds again one limit later', async () => {
    const { instance, state } = gate({ sessionTokens: 1000 });
    state.session = usage(1000);
    let passed = 0;
    const call = instance.beforeModelCall().then(() => { passed += 1; });
    await settle();
    expect(passed).toBe(0);
    expect(instance.paused).toMatchObject({ key: 'sessionTokens' });
    expect(state.changes).toHaveLength(1);

    instance.resume();
    await call;
    expect(passed).toBe(1);
    expect(instance.paused).toBeNull();
    expect(state.changes.at(-1)).toBeNull();

    state.session = usage(1999);
    await instance.beforeModelCall();
    state.session = usage(2000);
    const again = instance.beforeModelCall().then(() => { passed += 1; });
    await settle();
    expect(passed).toBe(1);
    expect(instance.paused).not.toBeNull();
    instance.resume();
    await again;
  });

  it('continues when the limit is raised or removed in Settings', async () => {
    const { instance, state } = gate({ dayUsd: 1 });
    state.day = usage(0, 1.5);
    let passed = false;
    const call = instance.beforeModelCall().then(() => { passed = true; });
    await settle();
    state.limits = { dayUsd: 1.2 };
    instance.recheck();
    await settle();
    expect(passed).toBe(false);
    state.limits = { dayUsd: 5 };
    instance.recheck();
    await call;
    expect(passed).toBe(true);
  });

  it('releases every held call together and reports the pause once', async () => {
    const { instance, state } = gate({ sessionTokens: 10 });
    state.session = usage(10);
    const calls = [instance.beforeModelCall(), instance.beforeModelCall(), instance.beforeModelCall()];
    await settle();
    expect(state.changes).toHaveLength(1);
    instance.resume();
    await Promise.all(calls);
    expect(state.changes).toHaveLength(2);
  });

  it('Stop ends the wait; a stopped chat is not let through', async () => {
    const { instance, state } = gate({ sessionTokens: 10 });
    state.session = usage(10);
    const controller = new AbortController();
    const call = instance.beforeModelCall(controller.signal).catch(error => error.message);
    await settle();
    controller.abort();
    expect(await call).toBe('Interrupted');
    await expect(instance.beforeModelCall(controller.signal)).rejects.toThrow('Interrupted');
    // The pause itself remains until the user decides.
    expect(instance.paused).not.toBeNull();
  });

  it('Resume does nothing when the chat is not paused', async () => {
    const { instance, state } = gate({ sessionTokens: 1000 });
    instance.resume();
    state.session = usage(1000);
    const held = instance.beforeModelCall().then(() => 'through');
    await settle();
    expect(instance.paused).not.toBeNull();
    instance.resume();
    expect(await held).toBe('through');
  });
});

describe('DailyUsageStore', () => {
  let dir: string;
  let file: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-usage-')); file = path.join(dir, 'usage', 'daily.json'); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('adds up a day and survives a restart', () => {
    const now = new Date(2026, 10, 25, 10);
    const store = new DailyUsageStore(file, () => now);
    expect(store.today()).toEqual(ZERO_USAGE);
    store.add(usage(100, 0.5));
    store.add(usage(50, 0.25));
    expect(store.today()).toEqual(usage(150, 0.75));
    expect(new DailyUsageStore(file, () => now).today()).toEqual(usage(150, 0.75));
  });

  it('starts again at zero on a new day and keeps earlier days apart', () => {
    let now = new Date(2026, 10, 25, 23, 59);
    const store = new DailyUsageStore(file, () => now);
    store.add(usage(100));
    now = new Date(2026, 10, 26, 0, 1);
    expect(store.today()).toEqual(ZERO_USAGE);
    store.add(usage(7));
    expect(store.today()).toEqual(usage(7));
    expect(dayKey(now)).toBe('2026-11-26');
  });

  it('ignores a corrupt file, bad entries and non-positive usage', () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '{not json');
    const now = new Date(2026, 10, 25);
    expect(new DailyUsageStore(file, () => now).today()).toEqual(ZERO_USAGE);
    fs.writeFileSync(file, JSON.stringify({ '2026-11-25': { tokens: -5, usd: 1 }, 'nope': { tokens: 1, usd: 1 }, '2026-11-24': { tokens: 9, usd: 0 } }));
    const store = new DailyUsageStore(file, () => now);
    expect(store.today()).toEqual(ZERO_USAGE);
    store.add(usage(0, 0));
    store.add(usage(-10, -1));
    expect(store.today()).toEqual(ZERO_USAGE);
  });

  it('keeps a bounded history', () => {
    let now = new Date(2026, 0, 1);
    const store = new DailyUsageStore(file, () => now);
    for (let day = 0; day < 60; day++) { now = new Date(2026, 0, 1 + day); store.add(usage(1)); }
    expect(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')))).toHaveLength(35);
  });
});

describe('withCostCap', () => {
  it('uses the tighter of the Settings limit and the chat\'s own cap', async () => {
    const { withCostCap } = await import('../../../src/services/budget/usageBudget.js');
    expect(withCostCap({ dayUsd: 9 }, 2)).toEqual({ dayUsd: 9, sessionUsd: 2 });
    expect(withCostCap({ sessionUsd: 1 }, 2).sessionUsd).toBe(1);
    expect(withCostCap({ sessionUsd: 5 }, 2).sessionUsd).toBe(2);
    expect(withCostCap({ sessionUsd: 5 }, undefined)).toEqual({ sessionUsd: 5 });
  });
});
