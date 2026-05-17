import { describe, expect, it } from 'vitest';
import { cashRunway, expenseChanges, importCashCsv, parseCashAmount, summarizeCash } from '../src/services/finance/analysis.js';

const header = 'date,description,category,type,amount,currency\n';

describe('Finance cash imports and analysis', () => {
  it('preserves quoted source text and calculates decimal amounts exactly', () => {
    const data = importCashCsv('\uFEFF' + header + '2026-01-01,"Acme, ""Inc""",Sales,income,0.10,USD\r\n2026-01-02,Sale,Sales,income,0.20,USD\n2026-01-03,Fee,Fees,expense,0.05,USD');
    expect(data.records[0].description).toBe('Acme, "Inc"');
    expect(summarizeCash(data.records)).toEqual([{ month: '2026-01', income: 30, expenses: 5, net: 25 }]);
  });

  it.each([
    '2026-02-30,Invalid,Sales,income,10,USD',
    '2026-01-01,Invalid,Sales,income,-10,USD',
    '2026-01-01,Invalid,Sales,income,0,USD',
    '2026-01-01,Invalid,Sales,income,1.001,USD',
    '2026-01-01,Invalid,Sales,transfer,10,USD',
    '2026-01-01,Invalid,Sales,income,10,JPY',
    '2026-01-01,"Unclosed,Sales,income,10,USD',
    '2026-01-01,"Closed"extra,Sales,income,10,USD',
    '2026-01-01,Invalid,Sales,income,10,USD,extra',
    '2026-01-01,Invalid,Sales,income,90071992547410,USD',
  ])('rejects invalid input: %s', (row) => {
    expect(() => importCashCsv(header + row)).toThrow();
  });

  it('rejects mixed currencies, empty files, and repeated headers', () => {
    expect(() => importCashCsv(header + '2026-01-01,A,Sales,income,10,USD\n2026-01-02,B,Sales,income,10,PKR')).toThrow('one currency');
    expect(() => importCashCsv(header)).toThrow('no transactions');
    expect(() => importCashCsv('date,date,category,type,amount,currency')).toThrow('headers');
  });

  it('flags duplicate candidates without silently removing legitimate repeated payments', () => {
    const row = '2026-01-01,Payment,Sales,income,10,USD';
    const data = importCashCsv(header + row + '\n' + row);
    expect(data.duplicateRows).toEqual([3]);
    expect(summarizeCash(data.records)[0].income).toBe(2000);
  });

  it('compares the immediate prior calendar month across year boundaries', () => {
    const data = importCashCsv(header + '2025-12-01,Hosting,Software,expense,10,USD\n2026-01-01,Hosting,Software,expense,15,USD\n2026-03-01,Hosting,Software,expense,20,USD');
    expect(expenseChanges(data.records, '2026-01')).toEqual([{ category: 'Software', current: 1500, previous: 1000, change: 500 }]);
    expect(expenseChanges(data.records, '2026-03')).toBeNull();
  });

  it('rejects aggregate overflow even when individual amounts fit', () => {
    expect(() => importCashCsv(header + '2026-01-01,A,Sales,income,50000000000000,USD\n2026-01-02,B,Sales,income,50000000000000,USD')).toThrow('Total exceeds');
  });

  it('handles depleting cash, sustainable cash flow, zero cash and invalid scenarios', () => {
    expect(cashRunway(10000, 1000, 3000)).toBe(5);
    expect(cashRunway(10000, 3000, 1000)).toBeNull();
    expect(cashRunway(10000, 1000, 1000)).toBeNull();
    expect(cashRunway(0, 3000, 1000)).toBe(0);
    expect(() => cashRunway(-1, 0, 100)).toThrow();
    expect(() => parseCashAmount('1e3')).toThrow();
  });
});
