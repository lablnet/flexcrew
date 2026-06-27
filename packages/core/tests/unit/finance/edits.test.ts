import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import {
  addTransaction, applyFinanceProposal, deleteTransaction, findDuplicateRows, latestFinanceMonth,
  nextSourceRow, normalizeTransaction, removeBudget, renameWorkspace, setBudget, updateTransaction, upsertScenario,
  removeScenario, setWorkspaceName,
} from '../../../src/services/finance/edits.js';
import { financeRecordsCsv, spreadsheetSafe } from '../../../src/services/finance/exports.js';
import { draftFromTransaction, transactionFromDraft } from '../../../src/services/finance/forms.js';
import type { FinanceProposal, FinanceScenario, FinanceWorkspaceInput } from '../../../src/types/finance.js';

const workspace = (): FinanceWorkspaceInput => ({
  name: 'Business',
  source: 'cash.csv',
  data: {
    currency: 'USD',
    records: [
      { sourceRow: 2, date: '2026-01-10', description: 'Client', category: 'Sales', type: 'income', amount: 100000 },
      { sourceRow: 3, date: '2026-01-20', description: 'Hosting', category: 'Software', type: 'expense', amount: 5000 },
      { sourceRow: 4, date: '2026-02-20', description: 'Hosting', category: 'Software', type: 'expense', amount: 6000 },
    ],
    duplicateRows: [],
  },
  budgets: [
    { month: '2026-01', category: 'Software', amount: 4000 },
    { month: '2026-02', category: 'Software', amount: 7000 },
  ],
  scenarios: [],
});

const scenario = (overrides: Partial<FinanceScenario> = {}): FinanceScenario => ({
  id: randomUUID(), name: 'Hire', startingCash: 1_000_000, monthlyIncome: 200_000, monthlyExpenses: 250_000,
  additionalMonthlyCost: 50_000, incomeChangePercent: 0, oneTimeCost: 0, ...overrides,
});

const proposal = (fields: Partial<FinanceProposal> & Pick<FinanceProposal, 'type'>): FinanceProposal => ({
  id: 'prop_test', description: 'test', status: 'pending', createdAt: new Date().toISOString(), ...fields,
});

describe('normalizeTransaction', () => {
  it('trims text and defaults an empty category', () => {
    expect(normalizeTransaction({ date: '2026-03-01', description: '  Rent ', category: ' ', type: 'expense', amount: 1 }))
      .toEqual({ date: '2026-03-01', description: 'Rent', category: 'Uncategorized', type: 'expense', amount: 1 });
  });

  it.each([
    [{ date: '2026-02-31' }, 'calendar date'],
    [{ date: '01/03/2026' }, 'calendar date'],
    [{ amount: 0 }, 'positive'],
    [{ amount: 12.5 }, 'positive'],
    [{ amount: -100 }, 'positive'],
    [{ type: 'transfer' as never }, 'income or expense'],
    [{ category: 'x'.repeat(201) }, '200'],
  ])('rejects %j', (override, message) => {
    expect(() => normalizeTransaction({ date: '2026-03-01', description: 'Rent', category: 'Rent', type: 'expense', amount: 100, ...override })).toThrow(message);
  });
});

describe('transaction edits', () => {
  it('never reuses a deleted row ID (regression: deleting the top row freed its ID)', () => {
    const removedTop = deleteTransaction(workspace(), 4);
    const added = addTransaction(removedTop, { date: '2026-02-21', description: 'New', category: 'Sales', type: 'income', amount: 1 });
    expect(added.data.records.at(-1)?.sourceRow).toBe(5);
    const again = addTransaction(deleteTransaction(added, 5), { date: '2026-02-22', description: 'Newer', category: 'Sales', type: 'income', amount: 1 });
    expect(again.data.records.at(-1)?.sourceRow).toBe(6);
  });

  it('accepts a blank description, matching imports that have none', () => {
    expect(updateTransaction(workspace(), 3, { date: '2026-01-20', description: '  ', category: 'Software', type: 'expense', amount: 5000 }).data.records[1].description).toBe('');
  });

  it('adds after the highest row without mutating the draft', () => {
    const draft = workspace();
    const next = addTransaction(draft, { date: '2026-02-21', description: 'Consulting', category: 'Sales', type: 'income', amount: 25000 });
    expect(next.data.records.at(-1)).toMatchObject({ sourceRow: 5, description: 'Consulting' });
    expect(draft.data.records).toHaveLength(3);
    expect(nextSourceRow(next.data)).toBe(6);
  });

  it('updates a row in place, keeping its row identity', () => {
    const next = updateTransaction(workspace(), 3, { date: '2026-01-21', description: 'Hosting (corrected)', category: 'Software', type: 'expense', amount: 5500 });
    expect(next.data.records.find((record) => record.sourceRow === 3)).toEqual({ sourceRow: 3, date: '2026-01-21', description: 'Hosting (corrected)', category: 'Software', type: 'expense', amount: 5500 });
    expect(next.data.records).toHaveLength(3);
  });

  it('deletes a row and refuses to delete the last remaining transaction', () => {
    const next = deleteTransaction(workspace(), 3);
    expect(next.data.records.map((record) => record.sourceRow)).toEqual([2, 4]);
    const single = deleteTransaction(deleteTransaction(workspace(), 3), 4);
    expect(() => deleteTransaction(single, 2)).toThrow('at least one transaction');
  });

  it('rejects unknown rows', () => {
    expect(() => updateTransaction(workspace(), 99, { date: '2026-01-01', description: 'x', category: 'x', type: 'income', amount: 1 })).toThrow('Row 99');
    expect(() => deleteTransaction(workspace(), 99)).toThrow('Row 99');
  });

  it('recomputes duplicate candidates after edits', () => {
    const duplicated = addTransaction(workspace(), { date: '2026-01-20', description: 'Hosting', category: 'Software', type: 'expense', amount: 5000 });
    expect(duplicated.data.duplicateRows).toEqual([5]);
    expect(deleteTransaction(duplicated, 5).data.duplicateRows).toEqual([]);
    expect(findDuplicateRows(workspace().data.records)).toEqual([]);
  });
});

describe('budget, scenario and name edits', () => {
  it('sets a budget for one month without touching other months of the same category', () => {
    const next = setBudget(workspace(), { month: '2026-02', category: 'Software', amount: 9000 });
    expect(next.budgets).toEqual(expect.arrayContaining([
      { month: '2026-01', category: 'Software', amount: 4000 },
      { month: '2026-02', category: 'Software', amount: 9000 },
    ]));
    expect(next.budgets).toHaveLength(2);
    expect(removeBudget(next, '2026-02', 'Software').budgets).toEqual([{ month: '2026-01', category: 'Software', amount: 4000 }]);
    expect(() => setBudget(workspace(), { month: '2026-13', category: 'Software', amount: 1 })).toThrow('YYYY-MM');
    expect(() => setBudget(workspace(), { month: '2026-02', category: 'Software', amount: -1 })).toThrow('non-negative');
  });

  it('replaces model-style scenario IDs with UUIDs and validates assumptions', () => {
    const next = upsertScenario(workspace(), scenario({ id: 'scen_1700000000000' }));
    expect(next.scenarios[0].id).toMatch(/^[0-9a-f-]{36}$/);
    const id = randomUUID();
    const edited = upsertScenario(upsertScenario(workspace(), scenario({ id })), scenario({ id, name: 'Hire later' }));
    expect(edited.scenarios).toHaveLength(1);
    expect(edited.scenarios[0].name).toBe('Hire later');
    expect(() => upsertScenario(workspace(), scenario({ startingCash: -1 }))).toThrow();
    expect(() => upsertScenario(workspace(), scenario({ name: ' ' }))).toThrow('Name');
  });

  it('trims workspace names', () => {
    expect(renameWorkspace(workspace(), '  Acme  ').name).toBe('Acme');
    expect(() => renameWorkspace(workspace(), ' ')).toThrow('name');
  });

  it('finds the latest month with data', () => {
    expect(latestFinanceMonth(workspace().data.records)).toBe('2026-02');
    expect(latestFinanceMonth([])).toBeNull();
  });
});

describe('applyFinanceProposal', () => {
  it('applies each proposal type', () => {
    const transaction = { date: '2026-02-25', description: 'Laptop', category: 'Equipment', type: 'expense' as const, amount: 150000 };
    expect(applyFinanceProposal(workspace(), proposal({ type: 'add_transaction', transaction })).data.records).toHaveLength(4);
    expect(applyFinanceProposal(workspace(), proposal({ type: 'update_transaction', sourceRow: 4, transaction })).data.records.find((record) => record.sourceRow === 4)?.description).toBe('Laptop');
    expect(applyFinanceProposal(workspace(), proposal({ type: 'delete_transaction', sourceRow: 4 })).data.records).toHaveLength(2);
    expect(applyFinanceProposal(workspace(), proposal({ type: 'add_scenario', scenario: scenario({ id: 'scen_x' }) })).scenarios).toHaveLength(1);
    expect(applyFinanceProposal(workspace(), proposal({ type: 'rename_workspace', workspaceName: 'Acme' })).name).toBe('Acme');
  });

  it('applies a budget without a month to the latest month only (regression: other months were wiped)', () => {
    const next = applyFinanceProposal(workspace(), proposal({ type: 'update_budget', budget: { category: 'Software', amount: 8000 } }));
    expect(next.budgets).toEqual(expect.arrayContaining([
      { month: '2026-01', category: 'Software', amount: 4000 },
      { month: '2026-02', category: 'Software', amount: 8000 },
    ]));
  });

  it('refuses a proposal made for a different workspace or a draft without that workspace', () => {
    const saved = { ...workspace(), id: 'ws-a', revision: 1 };
    const transaction = { date: '2026-02-25', description: 'Laptop', category: 'Equipment', type: 'expense' as const, amount: 1 };
    expect(() => applyFinanceProposal({ ...saved, id: 'ws-b' }, proposal({ type: 'add_transaction', workspaceId: 'ws-a', transaction }))).toThrow('different workspace');
    expect(() => applyFinanceProposal(workspace(), proposal({ type: 'add_transaction', workspaceId: 'ws-a', transaction }))).toThrow('different workspace');
    expect(applyFinanceProposal(saved, proposal({ type: 'add_transaction', workspaceId: 'ws-a', transaction })).data.records).toHaveLength(4);
  });

  it('refuses corrections and deletions when the row changed after the proposal', () => {
    const previous = { date: '2026-01-20', description: 'Hosting', category: 'Software', type: 'expense' as const, amount: 5000 };
    const edited = updateTransaction(workspace(), 3, { ...previous, amount: 7000 });
    expect(() => applyFinanceProposal(edited, proposal({ type: 'delete_transaction', sourceRow: 3, previous }))).toThrow('has changed');
    expect(() => applyFinanceProposal(edited, proposal({ type: 'update_transaction', sourceRow: 3, previous, transaction: { ...previous, amount: 5500 } }))).toThrow('has changed');
    expect(applyFinanceProposal(workspace(), proposal({ type: 'delete_transaction', sourceRow: 3, previous })).data.records).toHaveLength(2);
  });

  it('throws readable errors for incomplete or stale proposals', () => {
    expect(() => applyFinanceProposal(workspace(), proposal({ type: 'add_transaction' }))).toThrow('transaction');
    expect(() => applyFinanceProposal(workspace(), proposal({ type: 'delete_transaction', sourceRow: 42 }))).toThrow('Row 42');
    expect(() => applyFinanceProposal(workspace(), proposal({ type: 'unknown' as never }))).toThrow('Unsupported');
  });
});

describe('form drafts and export', () => {
  it('parses form text exactly into minor units and round-trips existing rows', () => {
    const input = transactionFromDraft({ date: '2026-03-01', description: ' Chairs ', category: 'Office', type: 'expense', amount: ' 450.10 ' });
    expect(input).toEqual({ date: '2026-03-01', description: 'Chairs', category: 'Office', type: 'expense', amount: 45010 });
    expect(draftFromTransaction(input).amount).toBe('450.10');
    expect(transactionFromDraft(draftFromTransaction(input))).toEqual(input);
  });

  it.each(['0', '0.00', '1.234', '-5', '1,000', 'abc', ''])('rejects amount %j', (amount) => {
    expect(() => transactionFromDraft({ date: '2026-03-01', description: 'x', category: 'x', type: 'expense', amount })).toThrow();
  });

  it('exports records with row IDs, decimal amounts and currency', () => {
    const csv = financeRecordsCsv(workspace().data.records.slice(0, 2), 'USD');
    expect(csv.split(/\r?\n/).slice(0, 3)).toEqual([
      'row,date,description,category,type,amount,currency',
      '2,2026-01-10,Client,Sales,income,1000.00,USD',
      '3,2026-01-20,Hosting,Software,expense,50.00,USD',
    ]);
  });
});

describe('review fixes', () => {
  it('refuses a proposal made for an older saved revision', () => {
    const saved = { ...workspace(), id: 'ws-a', revision: 2 };
    const rename = proposal({ type: 'rename_workspace', workspaceId: 'ws-a', revision: 1, workspaceName: 'Acme' });
    expect(() => applyFinanceProposal(saved, rename)).toThrow('made for revision 1');
    expect(applyFinanceProposal(saved, { ...rename, revision: 2 }).name).toBe('Acme');
  });

  it('rejects drafts whose combined totals cannot be saved, even when each month fits', () => {
    const half = Math.floor(Number.MAX_SAFE_INTEGER / 2) + 1;
    const base = { ...workspace(), data: { ...workspace().data, records: [{ sourceRow: 2, date: '2026-01-10', description: 'Big', category: 'Sales', type: 'income' as const, amount: half }] } };
    expect(() => addTransaction(base, { date: '2026-02-10', description: 'Big', category: 'Sales', type: 'income', amount: half })).toThrow();
  });
});

describe('scenario removal and name typing', () => {
  it('removes a scenario by id and allows an empty name only while typing', () => {
    const withScenario = upsertScenario(workspace(), scenario());
    expect(removeScenario(withScenario, withScenario.scenarios[0].id).scenarios).toEqual([]);
    expect(setWorkspaceName(workspace(), '').name).toBe('');
    expect(() => setWorkspaceName(workspace(), 'x'.repeat(121))).toThrow('120');
    expect(() => renameWorkspace(workspace(), '')).toThrow('name');
  });
});

import { formatCashAmount, parseCashAmount } from '../../../src/services/finance/analysis.js';

describe('formatCashAmount', () => {
  it('keeps every cent, even for the largest safe integer', () => {
    for (const minor of [0, 1, 5, 99, 100, 1050, 123456789, Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1]) {
      expect(parseCashAmount(formatCashAmount(minor))).toBe(minor);
    }
    expect(formatCashAmount(Number.MAX_SAFE_INTEGER - 1)).toBe('90071992547409.90');
    expect(formatCashAmount(-1050)).toBe('-10.50');
  });
});

describe('records CSV', () => {
  it('neutralizes spreadsheet formulas in imported text but leaves numbers alone', () => {
    expect(spreadsheetSafe('=SUM(A1)')).toBe("'=SUM(A1)");
    for (const lead of ['+', '-', '@', '\t', '\r']) expect(spreadsheetSafe(`${lead}x`)).toBe(`'${lead}x`);
    expect(spreadsheetSafe('\n=1+1')).toBe("'\n=1+1");
    expect(spreadsheetSafe('  =SUM(A1)')).toBe("'  =SUM(A1)");
    expect(spreadsheetSafe('Net -5 and a = b')).toBe('Net -5 and a = b');
    expect(spreadsheetSafe('Plain note')).toBe('Plain note');
    const csv = financeRecordsCsv([{ sourceRow: 2, date: '2026-01-01', description: '=HYPERLINK("x")', category: '@cat', type: 'expense', amount: 1050 }], 'USD');
    expect(csv).toContain(`'=HYPERLINK`);
    expect(csv).toContain(`'@cat`);
    expect(csv).toContain('10.50');
  });
});
