import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { convertImportToCurrency, rateOnOrBefore } from '../../../src/services/finance/currencyImport.js';
import { financeRecordsCsv } from '../../../src/services/finance/exports.js';
import { mapFinanceImport, mapFinanceImportRows, suggestFinanceMapping } from '../../../src/services/finance/mappedImport.js';
import { findDuplicateRows, updateTransaction } from '../../../src/services/finance/edits.js';
import { FinanceStore } from '../../../src/services/finance/store.js';
import { MarketDataCache } from '../../../src/services/finance/markets/cache.js';
import { createMarketDataService } from '../../../src/services/finance/markets/runtime.js';
import type { FinanceImportTable } from '../../../src/types/finance.js';
import type { FxRate } from '../../../src/types/financeMarkets.js';
import { fakeFetch } from './markets/fakeFetch.js';

const rate = (date: string, value: string): FxRate => ({ base: 'EUR', quote: 'USD', rate: value, date, provider: 'frankfurter', fetchedAt: '' });
// Friday 2 Jan 2026 and Monday 5 Jan 2026 are business days; the weekend between has no rate.
const eurUsd = [rate('2026-01-02', '1.10'), rate('2026-01-05', '1.20')];

const table: FinanceImportTable = {
  sheet: 'Sheet1',
  headers: ['Date', 'Description', 'Amount', 'Currency'],
  rows: [
    ['2026-01-02', 'US client', '1000.00', 'USD'],
    ['2026-01-03', 'Berlin hotel', '-100.00', 'EUR'],
    ['2026-01-05', 'Paris client', '50.00', 'EUR'],
  ],
};
const mapping = { ...suggestFinanceMapping(table.headers), defaultCurrency: 'USD' };

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));

describe('mixed-currency imports', () => {
  it('keeps each row’s currency and still refuses mixed rows in a single-currency import', () => {
    const mixed = mapFinanceImportRows(table, mapping);
    expect(mixed.currencies).toEqual(['EUR', 'USD']);
    expect(mixed.records.map((record) => record.currency)).toEqual(['USD', 'EUR', 'EUR']);
    expect(() => mapFinanceImport(table, mapping)).toThrow(/Source row 3: Import one currency at a time/);
  });

  it('converts foreign rows at the rate for their date (or the business day before) and keeps the original', async () => {
    const lookups: string[] = [];
    const converted = await convertImportToCurrency(mapFinanceImportRows(table, mapping), 'USD', async (currency, base, from, to) => {
      lookups.push(`${currency}->${base} ${from}..${to}`);
      return eurUsd;
    });
    expect(lookups).toEqual(['EUR->USD 2025-12-27..2026-01-05']);
    expect(converted.currency).toBe('USD');
    expect(converted.records.map((record) => [record.sourceRow, record.amount, record.original ?? null])).toEqual([
      [2, 100000, null],
      // Saturday 3 Jan uses Friday's rate: 100.00 EUR × 1.10 = 110.00 USD.
      [3, 11000, { amount: 10000, currency: 'EUR', rate: '1.10', rateDate: '2026-01-02', source: 'frankfurter' }],
      [4, 6000, { amount: 5000, currency: 'EUR', rate: '1.20', rateDate: '2026-01-05', source: 'frankfurter' }],
    ]);
  });

  it('stops with the row when no rate was published for it, instead of estimating', async () => {
    const lonely = { ...table, rows: [['2026-03-20', 'x', '5', 'EUR']] };
    await expect(convertImportToCurrency(mapFinanceImportRows(lonely, mapping), 'USD', async () => eurUsd)).rejects.toThrow(/Row 2: no published EUR to USD rate for 2026-03-20/);
  });

  it('refuses tampered rows from the renderer', async () => {
    const mixed = mapFinanceImportRows(table, mapping);
    const tampered = { ...mixed, records: [{ ...mixed.records[0], amount: -5 }] };
    await expect(convertImportToCurrency(tampered, 'USD', async () => eurUsd)).rejects.toThrow(/Row 2: Amount must be a positive/);
    await expect(convertImportToCurrency({ ...mixed, records: [{ ...mixed.records[0], currency: 'JPY' }] }, 'USD', async () => eurUsd)).rejects.toThrow(/unsupported currency/);
  });

  it('saves and reloads the original amounts, exports them, and clears them when a row is corrected', async () => {
    const converted = await convertImportToCurrency(mapFinanceImportRows(table, mapping), 'USD', async () => eurUsd);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-fx-import-'));
    dirs.push(dir);
    const store = new FinanceStore(dir);
    const saved = store.save({ name: 'Mixed', source: 'mixed.csv', data: converted, budgets: [], scenarios: [] });
    expect(store.load(saved.id).data.records[1].original).toEqual(converted.records[1].original);
    const csv = financeRecordsCsv(saved.data.records, 'USD');
    expect(csv.split('\n')[0]).toBe('row,date,description,category,type,amount,currency,original_amount,original_currency,rate,rate_date,rate_source');
    expect(csv).toContain('3,2026-01-03,Berlin hotel,Uncategorized,expense,110.00,USD,100.00,EUR,1.10,2026-01-02,frankfurter');
    const corrected = updateTransaction(saved, 3, { date: '2026-01-03', description: 'Berlin hotel', category: 'Travel', type: 'expense', amount: 12000 });
    expect(corrected.data.records[1].original).toBeUndefined();
  });

  it('rateOnOrBefore never reaches back more than a week', () => {
    expect(rateOnOrBefore(eurUsd, '2026-01-04')?.date).toBe('2026-01-02');
    expect(rateOnOrBefore(eurUsd, '2026-01-01')).toBeNull();
    expect(rateOnOrBefore(eurUsd, '2026-01-20')).toBeNull();
  });
});

describe('MarketDataService.fxSeries', () => {
  it('reads a date range in one Frankfurter request and caches past ranges', async () => {
    const fetch = fakeFetch([['/v2/rates', { body: [{ date: '2026-01-05', base: 'EUR', quote: 'USD', rate: 1.2 }, { date: '2026-01-02', base: 'EUR', quote: 'USD', rate: 1.1 }] }]]);
    const service = createMarketDataService({ settings: { enabled: true, priceProvider: 'none' } }, fetch, new MarketDataCache(null));
    const series = await service.fxSeries('eur', 'usd', '2026-01-01', '2026-01-05');
    expect(series.map((value) => [value.date, value.rate])).toEqual([['2026-01-02', '1.1'], ['2026-01-05', '1.2']]);
    await service.fxSeries('EUR', 'USD', '2026-01-01', '2026-01-05');
    expect(fetch.requests).toHaveLength(1);
    expect(fetch.requests[0].url).toContain('from=2026-01-01');
    await expect(service.fxSeries('EUR', 'USD', '2026-02-01', '2026-01-01')).rejects.toMatchObject({ code: 'invalid_input' });
  });
});

describe('conversion review fixes', () => {
  it('rebuilds renderer rows from trusted fields: no made-up conversions, no extra keys, own duplicates', async () => {
    const mixed = mapFinanceImportRows(table, mapping);
    const forged = {
      ...mixed,
      duplicateRows: [-1, 'abc', { x: 1 }],
      records: mixed.records.map((record, index) => (index === 0 ? { ...record, description: '  US client  ', original: { amount: 1, currency: 'EUR', rate: '999', rateDate: '2026-01-01', source: 'fake' }, evil: true } : record)),
    };
    const converted = await convertImportToCurrency(forged, 'USD', async () => eurUsd);
    expect(converted.records[0]).toEqual({ sourceRow: 2, date: '2026-01-02', description: 'US client', category: 'Uncategorized', type: 'income', amount: 100000 });
    expect(converted.duplicateRows).toEqual([]);
    await expect(convertImportToCurrency({ records: 'x' }, 'USD', async () => eurUsd)).rejects.toMatchObject({ code: 'invalid_input' });
  });

  it('never asks for rates after today in UTC, so today-dated rows convert in any timezone', async () => {
    const today = { ...table, rows: [['2026-01-06', 'Late', '10.00', 'EUR'], ['2026-01-02', 'US', '1', 'USD']] };
    const asked: string[] = [];
    const converted = await convertImportToCurrency(mapFinanceImportRows(today, mapping), 'USD', async (_c, _b, from, to) => { asked.push(`${from}..${to}`); return eurUsd; }, () => new Date('2026-01-05T21:30:00Z'));
    expect(asked).toEqual(['2025-12-29..2026-01-05']);
    expect(converted.records[0].original?.rateDate).toBe('2026-01-05');
  });

  it('compares converted rows as written when looking for duplicates', async () => {
    const lookalike = { ...table, rows: [['2026-01-05', 'Fee', '-1.20', 'USD'], ['2026-01-05', 'Fee', '-1.00', 'EUR']] };
    const converted = await convertImportToCurrency(mapFinanceImportRows(lookalike, mapping), 'USD', async () => eurUsd);
    expect(converted.records.map((record) => record.amount)).toEqual([120, 120]);
    expect(converted.duplicateRows).toEqual([]);
    expect(findDuplicateRows(converted.records)).toEqual([]);
  });

  it('keeps the conversion record when a correction leaves date and amount alone', async () => {
    const converted = await convertImportToCurrency(mapFinanceImportRows(table, mapping), 'USD', async () => eurUsd);
    const draft = { name: 'M', source: 's', data: converted, budgets: [], scenarios: [] };
    const recategorised = updateTransaction(draft, 3, { date: '2026-01-03', description: 'Berlin hotel', category: 'Travel', type: 'expense', amount: 11000 });
    expect(recategorised.data.records[1].original?.currency).toBe('EUR');
  });

  it('refuses a stored conversion record that describes no conversion', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-fx-store-'));
    dirs.push(dir);
    const record = { sourceRow: 2, date: '2026-01-02', description: '', category: 'X', type: 'income' as const, amount: 100, original: { amount: 100, currency: 'USD', rate: '1', rateDate: '2026-01-02', source: 'frankfurter' } };
    expect(() => new FinanceStore(dir).save({ name: 'M', source: 's', budgets: [], scenarios: [], data: { currency: 'USD', records: [record], duplicateRows: [] } })).toThrow(/invalid currency conversion/);
    expect(() => new FinanceStore(dir).save({ name: 'M', source: 's', budgets: [], scenarios: [], data: { currency: 'USD', records: [{ ...record, original: { ...record.original, currency: 'EUR', rate: '0.000' } }], duplicateRows: [] } })).toThrow(/invalid currency conversion/);
  });
});
