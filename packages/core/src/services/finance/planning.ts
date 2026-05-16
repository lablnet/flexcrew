import { cashRunway, parseCashAmount, summarizeCash, type CashRecord } from './analysis.js';
import type { FinanceBudget, FinanceScenario } from '../../types/finance.js';

export function checkedMoney(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Amounts must be non-negative safe integer minor units.');
  return value;
}

/** Categories with no budget remain unbudgeted, rather than being treated as a zero limit. */
export function compareBudgets(records: CashRecord[], budgets: FinanceBudget[], month: string) {
  const actuals = new Map<string, number>();
  const references = new Map<string, number[]>();
  for (const row of records) {
    if (!row.date.startsWith(month) || row.type !== 'expense') continue;
    actuals.set(row.category, checkedMoney((actuals.get(row.category) ?? 0) + row.amount));
    const rows = references.get(row.category) ?? [];
    rows.push(row.sourceRow);
    references.set(row.category, rows);
  }
  const limits = new Map(budgets.filter((budget) => budget.month === month).map((budget) => [budget.category, budget.amount]));
  return [...new Set([...actuals.keys(), ...limits.keys()])].sort().map((category) => {
    const actual = actuals.get(category) ?? 0;
    const budget = limits.get(category) ?? null;
    return { category, actual, budget, variance: budget === null ? null : actual - budget,
      sourceRows: references.get(category) ?? [] };
  });
}

/** Round percentage adjustments once to a minor unit; all subsequent arithmetic is integer. */
export function evaluateScenario(scenario: FinanceScenario) {
  for (const amount of [scenario.startingCash, scenario.monthlyIncome, scenario.monthlyExpenses, scenario.additionalMonthlyCost, scenario.oneTimeCost]) checkedMoney(amount);
  if (!Number.isFinite(scenario.incomeChangePercent) || scenario.incomeChangePercent < -100 || scenario.incomeChangePercent > 1000) throw new Error('Income change must be between -100% and 1000%.');
  const percentText = String(scenario.incomeChangePercent);
  if (!/^-?\d+(\.\d{1,2})?$/.test(percentText)) throw new Error('Use at most two decimal places for the income change percentage.');
  const percentageHundredths = parseCashAmount(percentText.replace(/^-/, '')) * (scenario.incomeChangePercent < 0 ? -1 : 1);
  // Integer basis-point arithmetic avoids floating-point errors at half-cent boundaries.
  const adjusted = (BigInt(scenario.monthlyIncome) * BigInt(10000 + percentageHundredths) + 5000n) / 10000n;
  const income = checkedMoney(Number(adjusted));
  const expenses = checkedMoney(scenario.monthlyExpenses + scenario.additionalMonthlyCost);
  const cash = Math.max(0, scenario.startingCash - scenario.oneTimeCost);
  return { income, expenses, availableCash: cash, upfrontShortfall: Math.max(0, scenario.oneTimeCost - scenario.startingCash), monthlyNet: income - expenses, runwayMonths: cashRunway(cash, income, expenses) };
}

/** Validate combined totals before accepting persisted data. */
export function validateFinanceTotals(records: CashRecord[]): void {
  const months = summarizeCash(records);
  checkedMoney(months.reduce((sum, month) => checkedMoney(sum + month.income), 0));
  checkedMoney(months.reduce((sum, month) => checkedMoney(sum + month.expenses), 0));
}
