import { evaluateScenario, validateFinanceTotals } from './planning.js';
import { FINANCE_MAX_BUDGETS, FINANCE_MAX_RECORDS, FINANCE_MAX_SCENARIOS, isCalendarDate, MONTH_PATTERN } from './validation.js';
import { summarizeCash, type CashImport, type CashRecord } from './analysis.js';
import type { FinanceBudget, FinanceProposal, FinanceScenario, FinanceTransactionInput, FinanceWorkspaceInput } from '../../types/finance.js';

/**
 * Pure draft edits shared by the desktop forms, agent proposals, and proposal approval.
 *
 * Every function returns a new workspace object and never mutates its input, so a
 * failed edit leaves the caller's draft untouched. Persistence stays in FinanceStore;
 * these helpers only enforce the same limits before a save is attempted.
 */

export { FINANCE_MAX_BUDGETS, FINANCE_MAX_RECORDS, FINANCE_MAX_SCENARIOS };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function positiveMinorUnits(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`${label} must be a positive whole number of minor units (100 = 1.00).`);
  return value;
}

function nonNegativeMinorUnits(value: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`${label} must be a non-negative whole number of minor units (100 = 1.00).`);
  return value;
}

/** Normalize and validate a transaction with the same limits FinanceStore enforces on save. */
export function normalizeTransaction(input: FinanceTransactionInput): FinanceTransactionInput {
  const date = String(input.date ?? '').trim();
  if (!isCalendarDate(date)) throw new Error('Use a real calendar date in YYYY-MM-DD format.');
  // Imports may contain blank descriptions, so edits accept them too (matching FinanceStore).
  const description = String(input.description ?? '').trim();
  if (description.length > 2000) throw new Error('Description must be 2,000 characters or fewer.');
  const category = String(input.category ?? '').trim() || 'Uncategorized';
  if (category.length > 200) throw new Error('Category must be 200 characters or fewer.');
  if (input.type !== 'income' && input.type !== 'expense') throw new Error('Type must be income or expense.');
  return { date, description, category, type: input.type, amount: positiveMinorUnits(input.amount, 'Amount') };
}

/**
 * Row ID for the next added transaction: after every existing row and after every row
 * ever handed out (the saved high-water mark), so a deleted row's ID is never reused.
 */
export function nextSourceRow(data: Pick<CashImport, 'records' | 'nextSourceRow'>): number {
  const afterExisting = data.records.reduce((max, record) => Math.max(max, record.sourceRow), 1) + 1;
  return Math.max(afterExisting, data.nextSourceRow ?? 0);
}

/** Duplicate candidates use the importer's key: same date, text, category, type and amount. */
export function findDuplicateRows(records: CashRecord[]): number[] {
  const seen = new Set<string>();
  const duplicates: number[] = [];
  for (const record of [...records].sort((a, b) => a.sourceRow - b.sourceRow)) {
    const key = JSON.stringify([record.date, record.description, record.category, record.type, record.amount]);
    if (seen.has(key)) duplicates.push(record.sourceRow);
    seen.add(key);
  }
  return duplicates;
}

function withRecords<T extends FinanceWorkspaceInput>(workspace: T, records: CashRecord[], nextRow?: number): T {
  // Same combined-total check as FinanceStore.save, so a draft never accepts data that cannot be saved.
  validateFinanceTotals(records);
  // Keep the high-water mark through deletions so freed row IDs are not handed out again.
  const highWater = Math.max(nextRow ?? 0, nextSourceRow(workspace.data));
  return { ...workspace, data: { ...workspace.data, records, duplicateRows: findDuplicateRows(records), nextSourceRow: highWater } };
}

function findRecordIndex(workspace: FinanceWorkspaceInput, sourceRow: number): number {
  const index = workspace.data.records.findIndex((record) => record.sourceRow === sourceRow);
  if (index < 0) throw new Error(`Row ${sourceRow} does not exist in this workspace.`);
  return index;
}

export function addTransaction<T extends FinanceWorkspaceInput>(workspace: T, input: FinanceTransactionInput): T {
  if (workspace.data.records.length >= FINANCE_MAX_RECORDS) throw new Error(`A workspace holds at most ${FINANCE_MAX_RECORDS.toLocaleString('en-US')} transactions.`);
  const record: CashRecord = { sourceRow: nextSourceRow(workspace.data), ...normalizeTransaction(input) };
  return withRecords(workspace, [...workspace.data.records, record], record.sourceRow + 1);
}

/** Corrections keep the row's identity so earlier citations still point at the same record. */
export function updateTransaction<T extends FinanceWorkspaceInput>(workspace: T, sourceRow: number, input: FinanceTransactionInput): T {
  const index = findRecordIndex(workspace, sourceRow);
  const records = [...workspace.data.records];
  records[index] = { sourceRow, ...normalizeTransaction(input) };
  return withRecords(workspace, records);
}

export function deleteTransaction<T extends FinanceWorkspaceInput>(workspace: T, sourceRow: number): T {
  findRecordIndex(workspace, sourceRow);
  if (workspace.data.records.length === 1) throw new Error('A workspace needs at least one transaction. Import new data to start over.');
  return withRecords(workspace, workspace.data.records.filter((record) => record.sourceRow !== sourceRow));
}

/** Budgets are per category and month; setting one never touches other months. */
export function setBudget<T extends FinanceWorkspaceInput>(workspace: T, input: FinanceBudget): T {
  const month = String(input.month ?? '').trim();
  if (!MONTH_PATTERN.test(month)) throw new Error('Budget month must be YYYY-MM.');
  const category = String(input.category ?? '').trim();
  if (!category) throw new Error('Enter a category.');
  if (category.length > 200) throw new Error('Category must be 200 characters or fewer.');
  const amount = nonNegativeMinorUnits(input.amount, 'Budget amount');
  const others = workspace.budgets.filter((budget) => !(budget.month === month && budget.category === category));
  if (others.length >= FINANCE_MAX_BUDGETS) throw new Error(`A workspace holds at most ${FINANCE_MAX_BUDGETS.toLocaleString('en-US')} budgets.`);
  return { ...workspace, budgets: [...others, { month, category, amount }] };
}

export function removeBudget<T extends FinanceWorkspaceInput>(workspace: T, month: string, category: string): T {
  return { ...workspace, budgets: workspace.budgets.filter((budget) => !(budget.month === month && budget.category === category)) };
}

function newScenarioId(): string {
  return globalThis.crypto.randomUUID();
}

/** Adds or replaces a scenario by ID; non-UUID IDs (e.g. from a model) are replaced so saving succeeds. */
export function upsertScenario<T extends FinanceWorkspaceInput>(workspace: T, input: FinanceScenario): T {
  const name = String(input.name ?? '').trim();
  if (!name) throw new Error('Name the scenario.');
  if (name.length > 120) throw new Error('Scenario name must be 120 characters or fewer.');
  const id = typeof input.id === 'string' && UUID.test(input.id) ? input.id : newScenarioId();
  const scenario: FinanceScenario = { ...input, id, name };
  evaluateScenario(scenario);
  const others = workspace.scenarios.filter((value) => value.id !== id);
  if (others.length >= FINANCE_MAX_SCENARIOS) throw new Error(`A workspace holds at most ${FINANCE_MAX_SCENARIOS} scenarios.`);
  return { ...workspace, scenarios: [...others, scenario] };
}

export function removeScenario<T extends FinanceWorkspaceInput>(workspace: T, id: string): T {
  return { ...workspace, scenarios: workspace.scenarios.filter((scenario) => scenario.id !== id) };
}

/** Strict rename used for proposals: the name is trimmed and must not be empty. */
export function renameWorkspace<T extends FinanceWorkspaceInput>(workspace: T, name: string): T {
  const trimmed = String(name ?? '').trim();
  if (!trimmed) throw new Error('Enter a workspace name.');
  if (trimmed.length > 120) throw new Error('Workspace name must be 120 characters or fewer.');
  return { ...workspace, name: trimmed };
}

/**
 * Lenient name edit for a text field updated on every keystroke: an empty name is allowed while
 * typing (saving is blocked until it is filled in), but the length limit always applies.
 */
export function setWorkspaceName<T extends FinanceWorkspaceInput>(workspace: T, name: string): T {
  if (name.length > 120) throw new Error('Workspace name must be 120 characters or fewer.');
  return { ...workspace, name };
}

/** The latest month with transactions; budgets proposed without a month apply there. */
export function latestFinanceMonth(records: CashRecord[]): string | null {
  return summarizeCash(records).at(-1)?.month ?? null;
}

function sameTransaction(record: CashRecord, expected: FinanceTransactionInput): boolean {
  return record.date === expected.date && record.description === expected.description && record.category === expected.category
    && record.type === expected.type && record.amount === expected.amount;
}

/**
 * A proposal is only valid for the saved workspace it was made against, and a correction or
 * deletion only for the row exactly as the agent saw it; anything else would edit the wrong data.
 */
function assertProposalTarget(workspace: FinanceWorkspaceInput, proposal: FinanceProposal): void {
  if (proposal.workspaceId !== undefined && workspace.id !== proposal.workspaceId) {
    throw new Error('This proposal belongs to a different workspace. Open that workspace to approve it.');
  }
  // Several proposals from one answer may be approved into the same draft; once a newer revision
  // is saved, older proposals were reasoned against data that no longer exists.
  if (proposal.revision !== undefined && workspace.revision !== proposal.revision) {
    throw new Error(`This proposal was made for revision ${proposal.revision}, but the workspace is on revision ${workspace.revision ?? 'draft'}. Ask Finance again for an up-to-date proposal.`);
  }
  if ((proposal.type === 'update_transaction' || proposal.type === 'delete_transaction') && proposal.previous && proposal.sourceRow !== undefined) {
    const current = workspace.data.records.find((record) => record.sourceRow === proposal.sourceRow);
    if (current && !sameTransaction(current, proposal.previous)) {
      throw new Error(`Row ${proposal.sourceRow} has changed since this proposal was made. Ask Finance again for an up-to-date proposal.`);
    }
  }
}

/** Apply an approved proposal to a draft. Throws with a readable reason when it no longer fits. */
export function applyFinanceProposal<T extends FinanceWorkspaceInput>(workspace: T, proposal: FinanceProposal): T {
  assertProposalTarget(workspace, proposal);
  switch (proposal.type) {
    case 'add_transaction':
      if (!proposal.transaction) throw new Error('The proposal has no transaction details.');
      return addTransaction(workspace, proposal.transaction);
    case 'update_transaction':
      if (!proposal.transaction || proposal.sourceRow === undefined) throw new Error('The proposal has no row or transaction details.');
      return updateTransaction(workspace, proposal.sourceRow, proposal.transaction);
    case 'delete_transaction':
      if (proposal.sourceRow === undefined) throw new Error('The proposal has no row to delete.');
      return deleteTransaction(workspace, proposal.sourceRow);
    case 'update_budget': {
      if (!proposal.budget) throw new Error('The proposal has no budget details.');
      const month = proposal.budget.month ?? latestFinanceMonth(workspace.data.records);
      if (!month) throw new Error('Choose a month for the budget.');
      return setBudget(workspace, { month, category: proposal.budget.category, amount: proposal.budget.amount });
    }
    case 'add_scenario':
      if (!proposal.scenario) throw new Error('The proposal has no scenario assumptions.');
      return upsertScenario(workspace, proposal.scenario);
    case 'rename_workspace':
      if (!proposal.workspaceName) throw new Error('The proposal has no workspace name.');
      return renameWorkspace(workspace, proposal.workspaceName);
    default:
      throw new Error(`Unsupported Finance proposal: ${(proposal as { type: string }).type}`);
  }
}
