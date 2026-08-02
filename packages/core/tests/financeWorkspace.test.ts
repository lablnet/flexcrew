import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { FinanceStore } from '../src/services/finance/store.js';
import { parseFinanceFile } from '../src/services/finance/importFile.js';
import { mapFinanceImport, suggestFinanceMapping } from '../src/services/finance/mappedImport.js';
import { compareBudgets, evaluateScenario } from '../src/services/finance/planning.js';
import { importCashCsv } from '../src/services/finance/analysis.js';
import { bindFinanceWorkspace, clearFinanceWorkspace, financeContext, withFinanceContext } from '../src/services/finance/context.js';
import { FinanceAnalyzeTool } from '../src/tools/finance/analyze.js';
import { FinanceProposeEditTool } from '../src/tools/finance/proposeEdit.js';
import { addTransaction, applyFinanceProposal, deleteTransaction, updateTransaction } from '../src/services/finance/edits.js';
import { inferRoleFromMode, ROLE_POLICIES } from '../src/agent/roles.js';
import { getAgentTools } from '../src/agent/graph/builder.js';
import { defaultSessionName, filterSessionsForTab, sessionModeForName } from '../src/utils/sessionNames.js';
import type { FinanceWorkspaceInput, FinanceScenario } from '../src/types/finance.js';

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); clearFinanceWorkspace('a'); clearFinanceWorkspace('b'); });
const csv = 'date,description,category,type,amount,currency\n2026-01-01,Client,Sales,income,1000,USD\n2026-01-02,Hosting,Software,expense,100,USD\n2026-02-02,Hosting,Software,expense,150,USD';
const input = (): FinanceWorkspaceInput => ({ name: 'Business', source: 'cash.csv', data: importCashCsv(csv), budgets: [], scenarios: [] });
const createStore = () => { const root = mkdtempSync(join(tmpdir(), 'finance-')); folders.push(root); return new FinanceStore(root); };
const scenario = (): FinanceScenario => ({ id: randomUUID(), name: 'Hire', startingCash: 1000000, monthlyIncome: 200000, monthlyExpenses: 250000, additionalMonthlyCost: 50000, oneTimeCost: 100000, incomeChangePercent: 10 });

describe('Finance persistence and planning', () => {
  it('restores imported rows, budgets and scenarios through a new store instance', () => {
    const store = createStore();
    const saved = store.save({ ...input(), budgets: [{ month: '2026-02', category: 'Software', amount: 12000 }], scenarios: [scenario()] });
    const restored = new FinanceStore(folders[0]).load(saved.id);
    expect(restored).toEqual(saved);
    expect(store.list()[0]).toMatchObject({ id: saved.id, recordCount: 3, currency: 'USD' });
    const next = store.save({ ...restored, name: 'Renamed' });
    expect(next.revision).toBe(2);
    expect(() => store.save({ ...restored, name: 'Stale overwrite' })).toThrow('changed');
    expect(store.load(saved.id).name).toBe('Renamed');
  });

  it('rejects invalid replacements and path traversal without altering the saved file', () => {
    const store = createStore();
    const saved = store.save(input());
    expect(() => store.save({ ...saved, data: { ...saved.data, records: [{ ...saved.data.records[0], date: '2026-02-30' }] } })).toThrow();
    expect(() => store.save({ ...saved, budgets: [{ month: '2026-02', category: 'A', amount: -1 }] })).toThrow();
    expect(() => store.load('../outside')).toThrow('Invalid');
    expect(store.load(saved.id)).toEqual(saved);
  });

  it('compares category limits, including zero budgets and unbudgeted spending', () => {
    const rows = input().data.records;
    const result = compareBudgets(rows, [{ month: '2026-02', category: 'Software', amount: 12000 }, { month: '2026-02', category: 'Payroll', amount: 0 }], '2026-02');
    expect(result.find((value) => value.category === 'Software')).toMatchObject({ actual: 15000, budget: 12000, variance: 3000, sourceRows: [4] });
    expect(result.find((value) => value.category === 'Payroll')).toMatchObject({ actual: 0, budget: 0, variance: 0 });
    expect(compareBudgets(rows, [], '2026-02')[0].budget).toBeNull();
  });

  it('calculates hiring, growth, and upfront costs with explicit assumptions', () => {
    expect(evaluateScenario(scenario())).toEqual({ income: 220000, expenses: 300000, availableCash: 900000, upfrontShortfall: 0, monthlyNet: -80000, runwayMonths: 11.25 });
    expect(evaluateScenario({ ...scenario(), oneTimeCost: 1100000 })).toMatchObject({ availableCash: 0, upfrontShortfall: 100000, runwayMonths: 0 });
    expect(() => evaluateScenario({ ...scenario(), incomeChangePercent: -101 })).toThrow();
    expect(() => evaluateScenario({ ...scenario(), monthlyExpenses: Number.MAX_SAFE_INTEGER })).toThrow();
    expect(evaluateScenario({ ...scenario(), monthlyIncome: 100, incomeChangePercent: 0.5 }).income).toBe(101);
    expect(() => evaluateScenario({ ...scenario(), incomeChangePercent: 0.001 })).toThrow('two decimal');
  });
});

describe('Finance flexible imports', () => {
  it('maps existing CSV names, signed amounts, thousands and day-first dates', async () => {
    const text = 'Transaction Date;Merchant;Value;Account\n01/02/2026;Client;1,200.50;Sales\n02/02/2026;Host;-100.25;Software';
    const preview = await parseFinanceFile('bank.csv', new TextEncoder().encode(text));
    const table = preview.tables[0];
    const mapping = { ...suggestFinanceMapping(table.headers), dateFormat: 'day-first' as const, defaultCurrency: 'PKR' };
    const data = mapFinanceImport(table, mapping);
    expect(data.currency).toBe('PKR');
    expect(data.records[0]).toMatchObject({ date: '2026-02-01', type: 'income', amount: 120050, sourceRow: 2 });
    expect(data.records[1]).toMatchObject({ type: 'expense', amount: 10025, sourceRow: 3 });
  });

  it('preserves source row identities through blank rows and recognizes debit types', () => {
    const table = { sheet: 'CSV', headers: ['Date', 'Description', 'Amount', 'Type'], rows: [['2026-01-01', 'Hosting', '10', 'Debit'], ['', '', '', ''], ['2026-01-01', 'Hosting', '10', 'Debit']] };
    const data = mapFinanceImport(table, suggestFinanceMapping(table.headers));
    expect(data.records.map((record) => record.sourceRow)).toEqual([2, 4]);
    expect(data.duplicateRows).toEqual([4]);
    expect(() => mapFinanceImport({ ...table, rows: [['01/02/2026', 'A', '10', 'Debit']] }, suggestFinanceMapping(table.headers))).toThrow('Source row 2');
  });

  it('reads XLSX sheet names, Excel dates, and values without executing formulas', async () => {
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Bank');
    sheet.addRow(['Date', 'Memo', 'Amount']);
    sheet.addRow([new Date('2026-02-01T00:00:00Z'), 'Host', -25.5]);
    const bytes = await book.xlsx.writeBuffer();
    const preview = await parseFinanceFile('bank.xlsx', new Uint8Array(bytes));
    expect(preview.tables[0].sheet).toBe('Bank');
    expect(mapFinanceImport(preview.tables[0], suggestFinanceMapping(preview.tables[0].headers)).records[0]).toMatchObject({ date: '2026-02-01', amount: 2550, type: 'expense' });
    sheet.getCell('C2').value = { formula: '1+1', result: 2 };
    await expect(parseFinanceFile('formula.xlsx', new Uint8Array(await book.xlsx.writeBuffer()))).rejects.toThrow('formulas');
  });
});

describe('Finance agent evidence', () => {
  it('scopes tools to immutable turn snapshots and returns numerical evidence and row IDs', async () => {
    const store = createStore();
    const a = store.save(input());
    const b = store.save({ ...input(), name: 'Other business' });
    bindFinanceWorkspace('a', a); bindFinanceWorkspace('b', b);
    a.data.records[0].amount = 1;
    const tool = new FinanceAnalyzeTool();
    const [first, second] = await Promise.all([
      withFinanceContext('a', async () => { await Promise.resolve(); return JSON.parse(await tool._call({ operation: 'transactions', month: '2026-01', type: 'income' })); }),
      withFinanceContext('b', async () => { await Promise.resolve(); return financeContext().name; }),
    ]);
    expect(first.workspace.name).toBe('Business');
    expect(first.result.records[0]).toMatchObject({ sourceRow: 2, amount: 100000 });
    expect(second).toBe('Other business');
    expect(() => financeContext()).toThrow('active Finance turn');
    clearFinanceWorkspace('a');
    expect(() => withFinanceContext('a', () => true)).toThrow('Select a saved');
  });

  it('has a dedicated role and session namespace, separate from other modes', () => {
    expect(inferRoleFromMode('finance')).toBe('finance');
    expect(ROLE_POLICIES.finance.allowedTools).toEqual(['finance_analyze', 'finance_propose_edit', 'finance_market', 'ask_multiple_choice']);
    expect(sessionModeForName('finance-test')).toBe('finance');
    expect(defaultSessionName('finance')).toMatch(/^finance-/);
    expect(filterSessionsForTab('code', [{ name: 'finance-test' } as any])).toEqual([]);
    expect(filterSessionsForTab('finance', [{ name: 'finance-test' } as any])).toHaveLength(1);
    const tools = getAgentTools({ role: 'finance', agentMode: 'finance', config: { allowedTools: ROLE_POLICIES.finance.allowedTools }, extraTools: [{ name: 'injected' }], mcpTools: [{ name: 'injected_mcp' }] } as any);
    expect(tools.map((tool) => tool.name).sort()).toEqual(['ask_multiple_choice', 'finance_analyze', 'finance_market', 'finance_propose_edit']);
    // The market tool reaches external providers, so agents outside Finance never receive it.
    const coding = getAgentTools({ role: 'coding', agentMode: 'build', config: {}, extraTools: [], mcpTools: [] } as any);
    expect(coding.map((tool) => tool.name)).not.toContain('finance_market');
  });
});

describe('Finance workspace deletion and recovery', () => {
  it('deletes only with the current revision and reports missing workspaces', () => {
    const store = createStore();
    const saved = store.save(input());
    const updated = store.save({ ...saved, name: 'Renamed' });
    expect(() => store.delete(saved.id, saved.revision)).toThrow('changed');
    expect(store.list()).toHaveLength(1);
    store.delete(updated.id, updated.revision);
    expect(store.list()).toEqual([]);
    expect(() => store.load(updated.id)).toThrow();
    expect(() => store.delete(updated.id, updated.revision)).toThrow('no longer exists');
    expect(() => store.delete('../escape', 1)).toThrow('Invalid Finance workspace ID');
  });

  it('refuses to delete while another process holds the workspace lock', () => {
    const store = createStore();
    const saved = store.save(input());
    writeFileSync(join(folders[0], `${saved.id}.json.lock`), '');
    expect(() => store.delete(saved.id, saved.revision)).toThrow('could not be deleted');
    expect(store.load(saved.id).id).toBe(saved.id);
  });

  it('lists readable workspaces even when one saved file is damaged', () => {
    const store = createStore();
    const saved = store.save(input());
    writeFileSync(join(folders[0], `${randomUUID()}.json`), '{ not json');
    expect(store.list().map((entry) => entry.id)).toEqual([saved.id]);
  });

  it('saves a draft that applied an agent-proposed scenario (regression: non-UUID IDs failed to save)', async () => {
    const store = createStore();
    const saved = store.save(input());
    bindFinanceWorkspace('a', saved);
    const result = JSON.parse(await withFinanceContext('a', () => new FinanceProposeEditTool()._call({
      type: 'add_scenario', description: 'Hire',
      scenario: { name: 'Hire', startingCash: 1000000, monthlyIncome: 200000, monthlyExpenses: 250000, additionalMonthlyCost: 50000, incomeChangePercent: 10, oneTimeCost: 100000 },
    })));
    const draft = applyFinanceProposal(saved, result.proposal);
    const next = store.save(draft);
    expect(next.revision).toBe(2);
    expect(store.load(saved.id).scenarios).toHaveLength(1);
  });

  it('saves drafts after adding, correcting and deleting transactions', () => {
    const store = createStore();
    const saved = store.save(input());
    let draft = addTransaction(saved, { date: '2026-02-10', description: 'Client', category: 'Sales', type: 'income', amount: 50000 });
    draft = updateTransaction(draft, 3, { date: '2026-01-02', description: 'Hosting', category: 'Software', type: 'expense', amount: 12000 });
    draft = deleteTransaction(draft, 4);
    const next = store.save(draft);
    expect(next.data.records.map((record) => [record.sourceRow, record.amount])).toEqual([[2, 100000], [3, 12000], [5, 50000]]);
  });
});
