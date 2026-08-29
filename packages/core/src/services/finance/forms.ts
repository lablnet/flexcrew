import { formatCashAmount, parseCashAmount } from './analysis.js';
import { normalizeHolding, normalizeTransaction } from './edits.js';
import type { FinanceBudget, FinanceHoldingInput, FinanceScenario, FinanceTransactionInput } from '../../types/finance.js';

/**
 * Conversions between what people type into Finance forms (decimal text) and validated domain
 * values (integer minor units). Draft edits themselves live in edits.ts.
 */

/** A transaction as typed in a form: the amount is still decimal text (e.g. "450.00"). */
export interface FinanceTransactionDraft {
  date: string;
  description: string;
  category: string;
  type: 'income' | 'expense';
  amount: string;
}

/** Convert form text into a validated transaction; amounts are parsed exactly into minor units. */
export function transactionFromDraft(draft: FinanceTransactionDraft): FinanceTransactionInput {
  const amount = parseCashAmount(draft.amount.trim());
  if (amount === 0) throw new Error('Amount must be greater than zero.');
  return normalizeTransaction({ date: draft.date, description: draft.description, category: draft.category, type: draft.type, amount });
}

/** The editable form view of an existing transaction. */
export function draftFromTransaction(transaction: FinanceTransactionInput): FinanceTransactionDraft {
  return { date: transaction.date, description: transaction.description, category: transaction.category, type: transaction.type, amount: formatCashAmount(transaction.amount) };
}

/** Parse a budget form for one month; the category is checked by setBudget when applied. */
export function budgetFromDraft(month: string, category: string, amount: string): FinanceBudget {
  if (!category.trim()) throw new Error('Enter a category.');
  return { month, category: category.trim(), amount: parseCashAmount(amount.trim()) };
}

/** Scenario assumptions as typed: money as decimal text, the cash-in change as a percentage. */
export interface FinanceScenarioDraft {
  name: string;
  startingCash: string;
  monthlyIncome: string;
  monthlyExpenses: string;
  additionalMonthlyCost: string;
  incomeChangePercent: string;
  oneTimeCost: string;
}

/** A new scenario form, starting from the selected month's observed cash flows. */
export function emptyScenarioDraft(baselineIncome: number, baselineExpenses: number, name = 'Base case'): FinanceScenarioDraft {
  return { name, startingCash: '', monthlyIncome: formatCashAmount(baselineIncome), monthlyExpenses: formatCashAmount(baselineExpenses), additionalMonthlyCost: '0', incomeChangePercent: '0', oneTimeCost: '0' };
}

/** Parse scenario form text; upsertScenario validates the assumptions when the scenario is applied. */
export function scenarioFromDraft(draft: FinanceScenarioDraft, id: string): FinanceScenario {
  if (!draft.name.trim()) throw new Error('Name the scenario.');
  if (!/^-?\d+(\.\d+)?$/.test(draft.incomeChangePercent.trim())) throw new Error('Enter an income change percentage.');
  return {
    id, name: draft.name.trim(),
    startingCash: parseCashAmount(draft.startingCash.trim()),
    monthlyIncome: parseCashAmount(draft.monthlyIncome.trim()),
    monthlyExpenses: parseCashAmount(draft.monthlyExpenses.trim()),
    additionalMonthlyCost: parseCashAmount(draft.additionalMonthlyCost.trim()),
    oneTimeCost: parseCashAmount(draft.oneTimeCost.trim()),
    incomeChangePercent: Number(draft.incomeChangePercent.trim()),
  };
}

/** The editable form view of a saved scenario. */
export function draftFromScenario(scenario: FinanceScenario): FinanceScenarioDraft {
  return {
    name: scenario.name, startingCash: formatCashAmount(scenario.startingCash), monthlyIncome: formatCashAmount(scenario.monthlyIncome),
    monthlyExpenses: formatCashAmount(scenario.monthlyExpenses), additionalMonthlyCost: formatCashAmount(scenario.additionalMonthlyCost),
    incomeChangePercent: String(scenario.incomeChangePercent), oneTimeCost: formatCashAmount(scenario.oneTimeCost),
  };
}

/** A holding as typed in a form: the cost basis is decimal text and may be left blank. */
export interface FinanceHoldingDraft {
  symbol: string;
  name: string;
  quantity: string;
  currency: string;
  costBasis: string;
  acquiredOn: string;
}

/**
 * A new, empty holding form. The trading currency starts blank on purpose: a default such as
 * the workspace currency would silently misvalue a holding whose provider reports no currency.
 */
export function emptyHoldingDraft(): FinanceHoldingDraft {
  return { symbol: '', name: '', quantity: '', currency: '', costBasis: '', acquiredOn: '' };
}

/** Convert form text into a validated holding; a blank cost basis means "unknown", not zero. */
export function holdingFromDraft(draft: FinanceHoldingDraft): FinanceHoldingInput {
  if (!draft.currency.trim()) throw new Error('Choose the currency this investment trades in.');
  const cost = draft.costBasis.trim();
  return normalizeHolding({
    symbol: draft.symbol, name: draft.name, quantity: draft.quantity, currency: draft.currency,
    costBasis: cost ? parseCashAmount(cost) : undefined, acquiredOn: draft.acquiredOn,
  });
}

/** The editable form view of an existing holding. */
export function draftFromHolding(holding: FinanceHoldingInput): FinanceHoldingDraft {
  return {
    symbol: holding.symbol, name: holding.name, quantity: holding.quantity, currency: holding.currency,
    costBasis: holding.costBasis === undefined ? '' : formatCashAmount(holding.costBasis), acquiredOn: holding.acquiredOn ?? '',
  };
}
