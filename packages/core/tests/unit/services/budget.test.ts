import { describe, it, expect } from 'vitest';
import { BudgetTracker } from '../../../src/services/agent/budget.js';

describe('BudgetTracker', () => {
  it('accumulates token counts and cost estimates', () => {
    const tracker = new BudgetTracker();
    tracker.addEstimate(1000, 500, 'claude-3-5-sonnet');
    tracker.addEstimate(2000, 1000, 'claude-3-5-sonnet');

    expect(tracker.inputTokens).toBe(3000);
    expect(tracker.outputTokens).toBe(1500);
    expect(tracker.spentUsd).toBeGreaterThan(0);
  });

  it('uses lower rates for mini/haiku models', () => {
    const mini = new BudgetTracker();
    const full = new BudgetTracker();
    mini.addEstimate(1_000_000, 1_000_000, 'gpt-4o-mini');
    full.addEstimate(1_000_000, 1_000_000, 'gpt-4');

    expect(mini.spentUsd).toBeLessThan(full.spentUsd);
  });

  it('detects when budget limit is exceeded', () => {
    const tracker = new BudgetTracker();
    tracker.spentUsd = 5;

    expect(tracker.isOverBudget(undefined)).toBe(false);
    expect(tracker.isOverBudget(0)).toBe(false);
    expect(tracker.isOverBudget(10)).toBe(false);
    expect(tracker.isOverBudget(5)).toBe(true);
    expect(tracker.isOverBudget(3)).toBe(true);
  });

  it('formats a human-readable summary', () => {
    const tracker = new BudgetTracker();
    tracker.addEstimate(1200, 300, 'claude-haiku');

    const summary = tracker.summary();
    expect(summary).toMatch(/^\$/);
    expect(summary).toContain('1,200');
    expect(summary).toContain('300');
    expect(summary).toContain('in /');
    expect(summary).toContain('out tokens');
  });
});