import { parseCsv } from '../../utils/csv.js';
import { isCalendarDate } from './validation.js';

/** Cash analysis uses integer minor units; it does not infer accounting revenue or profit. */
export interface CashRecord {
  sourceRow: number;
  date: string;
  description: string;
  category: string;
  type: 'income' | 'expense';
  /** Positive minor units in the workspace currency. */
  amount: number;
  /** Set when the transaction happened in another currency and was converted on import. */
  original?: OriginalAmount;
}

/** The amount as it appeared in the import, and the published rate used to convert it. */
export interface OriginalAmount {
  /** Positive minor units in `currency`. */
  amount: number;
  currency: string;
  /** Units of the workspace currency per one unit of `currency`, as an exact decimal string. */
  rate: string;
  /** Date the rate was published for (the transaction date, or the last business day before it). */
  rateDate: string;
  /** Who published the rate, for example "frankfurter". */
  source: string;
}

/** Records before conversion: each keeps the currency it was written in. */
export interface MixedCashImport {
  records: Array<CashRecord & { currency: string }>;
  duplicateRows: number[];
  /** Every currency that appears, most frequent first. */
  currencies: string[];
}

export interface CashImport {
  currency: string;
  records: CashRecord[];
  duplicateRows: number[];
  /**
   * Next row ID for manually added transactions. Kept after deletions so a row ID is never
   * reused and earlier citations cannot point at a different record. Absent on older saves.
   */
  nextSourceRow?: number;
}

export interface CashMonth {
  month: string;
  income: number;
  expenses: number;
  net: number;
}

export const FINANCE_CURRENCIES = ['USD', 'PKR', 'EUR', 'GBP', 'CAD', 'AUD'] as const;

/**
 * Decimal text for integer minor units (1050 -> "10.50"); the inverse of parseCashAmount.
 * Uses integer arithmetic so large safe integers keep every cent (no float division).
 */
export function formatCashAmount(minorUnits: number): string {
  const sign = minorUnits < 0 ? '-' : '';
  const absolute = Math.abs(minorUnits);
  const cents = absolute % 100;
  // absolute - cents is an exact multiple of 100, so this division is exact.
  return `${sign}${(absolute - cents) / 100}.${String(cents).padStart(2, '0')}`;
}

/** Parse decimal text exactly, rejecting ambiguous separators and fractional minor units. */
export function parseCashAmount(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) throw new Error('Use a positive decimal amount with at most two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount)) throw new Error('Amount exceeds the supported range.');
  return amount;
}

function safeAdd(left: number, right: number): number {
  const result = left + right;
  if (!Number.isSafeInteger(result)) throw new Error('Total exceeds the supported range.');
  return result;
}

/** Re-export unified CSV reader for backward compatibility. */
export const readCsv = (text: string, delimiter = ','): string[][] => parseCsv(text, { delimiter });

/** Validate parsed tabular cash rows before publishing any records; duplicate candidates remain visible. */
export function validateCashRows(headers: string[], rows: string[][]): CashImport {
  const mixed = validateMixedCashRows(headers, rows);
  if (mixed.currencies.length > 1) {
    const second = mixed.records.find((record) => record.currency !== mixed.records[0].currency)!;
    throw new Error(`Row ${second.sourceRow}: Import one currency at a time.`);
  }
  return { currency: mixed.currencies[0], records: mixed.records.map(({ currency: _currency, ...record }) => record), duplicateRows: mixed.duplicateRows };
}

/**
 * Validate rows that may be in several currencies. Each record keeps its own currency, so the
 * caller can convert foreign rows to the workspace currency with published rates.
 */
export function validateMixedCashRows(headers: string[], rows: string[][]): MixedCashImport {
  const normalizedHeaders = headers.map((cell) => cell.toLowerCase().trim());
  const required = ['date', 'description', 'category', 'type', 'amount', 'currency'];
  if (!headers || headers.length !== required.length || new Set(normalizedHeaders).size !== headers.length || required.some((key) => !normalizedHeaders.includes(key))) {
    throw new Error(`CSV headers must be: ${required.join(',')}`);
  }
  const records: Array<CashRecord & { currency: string }> = [], duplicateRows: number[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  rows.forEach((cells, index) => {
    const sourceRow = index + 2;
    if (cells.every((cell) => !cell)) return;
    const fail = (message: string): never => { throw new Error(`Row ${sourceRow}: ${message}`); };
    if (cells.length !== headers.length) fail('Wrong number of columns.');
    const get = (key: string) => cells[normalizedHeaders.indexOf(key)];
    const date = get('date');
    if (!isCalendarDate(date)) fail('Use a valid YYYY-MM-DD date.');
    const type = get('type').toLowerCase();
    if (type !== 'income' && type !== 'expense') fail('Type must be income or expense.');
    const rowCurrency = get('currency').toUpperCase();
    if (!FINANCE_CURRENCIES.some((supported) => supported === rowCurrency)) fail(`Supported currencies: ${FINANCE_CURRENCIES.join(', ')}.`);
    counts.set(rowCurrency, (counts.get(rowCurrency) ?? 0) + 1);
    let amount: number;
    try { amount = parseCashAmount(get('amount')); } catch (error) { return fail((error as Error).message); }
    if (amount === 0) fail('Amount must be greater than zero.');
    const record = { sourceRow, date, description: get('description'), category: get('category') || 'Uncategorized', type: type as CashRecord['type'], amount, currency: rowCurrency };
    const key = JSON.stringify([date, record.description, record.category, type, amount, rowCurrency]);
    if (seen.has(key)) duplicateRows.push(sourceRow);
    seen.add(key);
    records.push(record);
  });
  if (!records.length) throw new Error('CSV contains no transactions.');
  summarizeCash(records); // Reject overflow before the UI accepts the import.
  const currencies = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([value]) => value);
  return { records, duplicateRows, currencies };
}

/** Validate the whole import before publishing any records; duplicate candidates remain visible. */
export function importCashCsv(text: string): CashImport {
  if (text.length > 5_000_000) throw new Error('Normalized import must be smaller than 5 MB.');
  const rows = parseCsv(text);
  const headers = rows.shift();
  if (!headers) throw new Error('CSV headers must be: date,description,category,type,amount,currency');
  return validateCashRows(headers, rows);
}

export function summarizeCash(records: CashRecord[]): CashMonth[] {
  const months = new Map<string, CashMonth>();
  for (const record of records) {
    const month = record.date.slice(0, 7);
    const summary = months.get(month) ?? { month, income: 0, expenses: 0, net: 0 };
    if (record.type === 'income') summary.income = safeAdd(summary.income, record.amount);
    else summary.expenses = safeAdd(summary.expenses, record.amount);
    summary.net = summary.income - summary.expenses;
    months.set(month, summary);
  }
  return [...months.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/** Compare a calendar month with its immediate predecessor, including missing prior data. */
export function expenseChanges(records: CashRecord[], month: string) {
  const date = new Date(`${month}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() - 1);
  const previous = date.toISOString().slice(0, 7);
  if (!records.some((record) => record.date.startsWith(previous))) return null;
  const categories = new Map<string, { category: string; current: number; previous: number }>();
  for (const record of records) {
    const period = record.date.slice(0, 7);
    if (record.type !== 'expense' || (period !== month && period !== previous)) continue;
    const value = categories.get(record.category) ?? { category: record.category, current: 0, previous: 0 };
    if (period === month) value.current = safeAdd(value.current, record.amount);
    else value.previous = safeAdd(value.previous, record.amount);
    categories.set(record.category, value);
  }
  return [...categories.values()].map((value) => ({ ...value, change: value.current - value.previous })).sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

/** Constant monthly cash-flow scenario; null means no depletion at the supplied rate. */
export function cashRunway(balance: number, income: number, expenses: number): number | null {
  for (const amount of [balance, income, expenses]) {
    if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Scenario amounts must be non-negative minor units.');
  }
  if (balance === 0) return 0;
  const burn = expenses - income;
  return burn > 0 ? balance / burn : null;
}
