import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importCashCsv } from '../../../src/services/finance/analysis.js';
import { addHolding, applyFinanceProposal, normalizeHolding, removeHolding, updateHolding, workspaceHoldings } from '../../../src/services/finance/edits.js';
import { draftFromHolding, emptyHoldingDraft, holdingFromDraft } from '../../../src/services/finance/forms.js';
import { FinanceStore } from '../../../src/services/finance/store.js';
import { FINANCE_MAX_HOLDINGS } from '../../../src/services/finance/validation.js';
import type { FinanceHoldingInput, FinanceProposal, FinanceWorkspaceInput } from '../../../src/types/finance.js';

const workspace = (): FinanceWorkspaceInput => ({
  name: 'Business', source: 'cash.csv', budgets: [], scenarios: [],
  data: importCashCsv('date,description,category,type,amount,currency\n2026-01-01,Client,Sales,income,1000,USD'),
});
const apple: FinanceHoldingInput = { symbol: 'aapl', name: ' Apple ', quantity: '10.50', currency: 'usd', costBasis: 150000 };
const proposal = (fields: Partial<FinanceProposal> & Pick<FinanceProposal, 'type'>): FinanceProposal => ({
  id: 'prop_test', description: 'test', status: 'pending', createdAt: new Date().toISOString(), ...fields,
});

const folders: string[] = [];
afterEach(() => {
  for (const folder of folders.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

describe('normalizeHolding', () => {
  it('canonicalizes symbol, name, quantity and currency', () => {
    expect(normalizeHolding(apple)).toEqual({ symbol: 'AAPL', name: 'Apple', quantity: '10.50', currency: 'USD', costBasis: 150000 });
    expect(normalizeHolding({ ...apple, quantity: '007', costBasis: undefined }).quantity).toBe('7');
  });

  it('rejects unsafe or impossible values with readable reasons', () => {
    expect(() => normalizeHolding({ ...apple, symbol: 'AAPL?x=1' })).toThrow(/ticker/);
    expect(() => normalizeHolding({ ...apple, quantity: '0' })).toThrow(/Quantity/);
    expect(() => normalizeHolding({ ...apple, quantity: '-1' })).toThrow(/Quantity/);
    expect(() => normalizeHolding({ ...apple, quantity: '1.123456789' })).toThrow(/8 decimal/);
    expect(() => normalizeHolding({ ...apple, currency: 'JPY' })).toThrow(/Supported currencies/);
    expect(() => normalizeHolding({ ...apple, costBasis: -1 })).toThrow(/Cost basis/);
    expect(() => normalizeHolding({ ...apple, costBasis: 1.5 })).toThrow(/Cost basis/);
    expect(() => normalizeHolding({ ...apple, acquiredOn: '2026-02-30' })).toThrow(/calendar date/);
    expect(() => normalizeHolding({ ...apple, name: 'x'.repeat(121) })).toThrow(/120/);
  });
});

describe('holding edits', () => {
  it('adds, updates and removes holdings without mutating the draft', () => {
    const start = workspace();
    const added = addHolding(start, apple);
    expect(workspaceHoldings(start)).toEqual([]);
    const [holding] = workspaceHoldings(added);
    expect(holding.id).toMatch(/^[0-9a-f-]{36}$/);
    const updated = updateHolding(added, holding.id, { ...apple, quantity: '12' });
    expect(workspaceHoldings(updated)[0]).toMatchObject({ id: holding.id, quantity: '12' });
    expect(workspaceHoldings(removeHolding(updated, holding.id))).toEqual([]);
    expect(() => removeHolding(updated, 'missing')).toThrow(/does not exist/);
  });

  it('keeps one holding per symbol and enforces the limit', () => {
    const added = addHolding(workspace(), apple);
    expect(() => addHolding(added, { ...apple, quantity: '1' })).toThrow(/already a holding/);
    const msft = addHolding(added, { ...apple, symbol: 'MSFT' });
    expect(() => updateHolding(msft, workspaceHoldings(msft)[1].id, apple)).toThrow(/already a holding/);
    const full = { ...workspace(), holdings: Array.from({ length: FINANCE_MAX_HOLDINGS }, (_, index) => ({ id: `id-${index}`, symbol: `S${index}`, name: '', quantity: '1', currency: 'USD' })) };
    expect(() => addHolding(full, apple)).toThrow(/at most/);
  });

  it('applies holding proposals and refuses ones made against a changed holding', () => {
    const added = { ...addHolding(workspace(), apple), id: 'ws', revision: 2 };
    const [holding] = workspaceHoldings(added);
    const previousHolding = normalizeHolding(apple);
    const update = proposal({ type: 'update_holding', workspaceId: 'ws', revision: 2, holdingId: holding.id, previousHolding, holding: { ...previousHolding, quantity: '20' } });
    expect(workspaceHoldings(applyFinanceProposal(added, update))[0].quantity).toBe('20');
    const changed = updateHolding(added, holding.id, { ...apple, quantity: '11' });
    expect(() => applyFinanceProposal(changed, update)).toThrow(/has changed/);
    expect(() => applyFinanceProposal(changed, proposal({ type: 'remove_holding', workspaceId: 'ws', revision: 2, holdingId: holding.id, previousHolding }))).toThrow(/has changed/);
    expect(() => applyFinanceProposal(added, { ...update, revision: 1 })).toThrow(/revision 1/);
    expect(workspaceHoldings(applyFinanceProposal(added, proposal({ type: 'add_holding', holding: { ...apple, symbol: 'VOO' } })))).toHaveLength(2);
    expect(() => applyFinanceProposal(added, proposal({ type: 'add_holding' }))).toThrow(/no holding/);
  });
});

describe('holding forms', () => {
  it('parses decimal cost text and keeps a blank cost as unknown', () => {
    const draft = { ...emptyHoldingDraft(), currency: 'USD', symbol: 'aapl', quantity: '3', costBasis: '450.25' };
    expect(holdingFromDraft(draft)).toEqual({ symbol: 'AAPL', name: '', quantity: '3', currency: 'USD', costBasis: 45025 });
    expect(holdingFromDraft({ ...draft, costBasis: '' }).costBasis).toBeUndefined();
    expect(draftFromHolding({ symbol: 'AAPL', name: '', quantity: '3', currency: 'USD', costBasis: 45025 }).costBasis).toBe('450.25');
    expect(() => holdingFromDraft({ ...draft, costBasis: '1,000' })).toThrow();
  });
});

describe('FinanceStore with holdings', () => {
  const store = () => {
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-holdings-'));
    folders.push(folder);
    return new FinanceStore(folder);
  };

  it('saves and reloads holdings, and loads workspaces saved before holdings existed', () => {
    const finance = store();
    const legacy = finance.save(workspace());
    expect(finance.load(legacy.id).holdings).toBeUndefined();
    const saved = finance.save({ ...addHolding(legacy, apple), id: legacy.id, revision: legacy.revision });
    expect(finance.load(saved.id).holdings).toEqual(workspaceHoldings(saved));
  });

  it('refuses holdings the edit service would not produce', () => {
    const finance = store();
    const holding = { id: globalThis.crypto.randomUUID(), symbol: 'aapl', name: '', quantity: '1', currency: 'USD' };
    expect(() => finance.save({ ...workspace(), holdings: [holding] })).toThrow(/not valid/);
    const valid = { ...holding, symbol: 'AAPL' };
    expect(() => finance.save({ ...workspace(), holdings: [valid, { ...valid, id: globalThis.crypto.randomUUID() }] })).toThrow(/one holding per symbol/);
    expect(() => finance.save({ ...workspace(), holdings: [valid, { ...valid, symbol: 'MSFT' }] })).toThrow(/IDs must be unique/);
  });
});
