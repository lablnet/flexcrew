import { describe, expect, it } from 'vitest';
import { importCashCsv } from '../../../src/services/finance/analysis.js';
import { addHolding, importHoldings, workspaceHoldings } from '../../../src/services/finance/edits.js';
import { mapHoldingsImport, statementNumber, suggestHoldingsMapping } from '../../../src/services/finance/holdingsImport.js';
import type { FinanceImportTable, FinanceWorkspaceInput } from '../../../src/types/finance.js';

const table = (headers: string[], rows: string[][]): FinanceImportTable => ({ sheet: 'Positions', headers, rows });
const statement = table(
  ['Symbol', 'Description', 'Quantity', 'Cost Basis Total', 'Currency'],
  [
    ['AAPL', 'Apple Inc', '10', '$1,500.00', 'USD'],
    ['AAPL', 'Apple Inc', '2.5', '400.10', 'USD'],
    ['VOD', 'Vodafone', '100', '', 'GBP'],
    ['', 'Cash & equivalents', '', '2,000.00', 'USD'],
    ['TSLA', 'Tesla', '-5', '1000', 'USD'],
    ['', '', '', '', ''],
    ['Total', '', '', '9,999.00', ''],
  ],
);
const workspace = (): FinanceWorkspaceInput => ({
  name: 'B', source: 's', budgets: [], scenarios: [],
  data: importCashCsv('date,description,category,type,amount,currency\n2026-01-01,C,S,income,10,USD'),
});

describe('suggestHoldingsMapping', () => {
  it('recognises common brokerage headers', () => {
    expect(suggestHoldingsMapping(statement.headers)).toEqual({ symbol: 0, quantity: 2, costBasis: 3, currency: 4, name: 1, defaultCurrency: '' });
    expect(suggestHoldingsMapping(['Ticker', 'Shares', 'Book Cost', 'Security Name'])).toMatchObject({ symbol: 0, quantity: 1, costBasis: 2, name: 3, currency: -1 });
  });
});

describe('statementNumber', () => {
  it('drops currency symbols and comma grouping but never guesses a decimal comma', () => {
    expect(statementNumber('$1,500.00')).toBe('1500.00');
    expect(statementNumber(' 2,345 ')).toBe('2345');
    expect(statementNumber('PKR 1,000.5')).toBe('1000.5');
    expect(statementNumber('1,5')).toBe('1,5');
  });
});

describe('mapHoldingsImport', () => {
  it('adds lots of the same symbol exactly and explains every skipped row', () => {
    const result = mapHoldingsImport(statement, suggestHoldingsMapping(statement.headers));
    expect(result.holdings).toEqual([
      { symbol: 'AAPL', name: 'Apple Inc', quantity: '12.5', currency: 'USD', costBasis: 190010 },
      { symbol: 'VOD', name: 'Vodafone', quantity: '100', currency: 'GBP' },
    ]);
    expect(result.merged).toEqual(['AAPL']);
    expect(result.skipped.map((entry) => entry.row)).toEqual([5, 6, 8]);
    expect(result.skipped[1].reason).toMatch(/Short positions/);
    expect(result.skipped[2].reason).toMatch(/No currency|ticker/);
  });

  it('keeps the cost unknown when any lot has none, and needs a currency for every row', () => {
    const lots = table(['Symbol', 'Quantity', 'Cost'], [['MSFT', '1', '300'], ['MSFT', '1', '']]);
    expect(() => mapHoldingsImport(lots, { ...suggestHoldingsMapping(lots.headers) })).toThrow(/No positions/);
    const result = mapHoldingsImport(lots, { ...suggestHoldingsMapping(lots.headers), defaultCurrency: 'usd' });
    expect(result.holdings).toEqual([{ symbol: 'MSFT', name: '', quantity: '2', currency: 'USD' }]);
  });

  it('requires the symbol and quantity columns', () => {
    expect(() => mapHoldingsImport(statement, { ...suggestHoldingsMapping(statement.headers), quantity: -1 })).toThrow(/quantity column/);
  });
});

describe('importHoldings', () => {
  it('updates matching symbols (keeping their ids) and adds new ones, or replaces the list', () => {
    const start = addHolding(addHolding(workspace(), { symbol: 'AAPL', name: '', quantity: '1', currency: 'USD' }), { symbol: 'IBM', name: '', quantity: '3', currency: 'USD' });
    const appleId = workspaceHoldings(start)[0].id;
    const positions = [{ symbol: 'AAPL', name: 'Apple', quantity: '12.5', currency: 'USD', costBasis: 190010 }, { symbol: 'VOD', name: '', quantity: '100', currency: 'GBP' }];
    const updated = workspaceHoldings(importHoldings(start, positions, 'update'));
    expect(updated.map((holding) => holding.symbol)).toEqual(['IBM', 'AAPL', 'VOD']);
    expect(updated.find((holding) => holding.symbol === 'AAPL')).toMatchObject({ id: appleId, quantity: '12.5' });
    const replaced = workspaceHoldings(importHoldings(start, positions, 'replace'));
    expect(replaced.map((holding) => holding.symbol)).toEqual(['AAPL', 'VOD']);
    expect(replaced[0].id).toBe(appleId);
    expect(() => importHoldings(start, [positions[0], positions[0]], 'update')).toThrow(/more than once/);
  });
});
