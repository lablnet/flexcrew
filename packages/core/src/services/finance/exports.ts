import { formatCashAmount, summarizeCash, type CashRecord } from './analysis.js';
import { formatCsv } from '../../utils/csv.js';

/**
 * Imported text is untrusted: a cell that starts with = + - @ (or a tab, CR or line feed, with or
 * without leading spaces) can run as a formula in Excel, Numbers and Sheets. Prefixing an
 * apostrophe keeps it as plain text.
 */
export function spreadsheetSafe(text: string): string {
  return /^(?:[=+\-@\t\r\n]|\s+[=+\-@])/.test(text) ? `'${text}` : text;
}

/**
 * CSV of transactions with row IDs, decimal amounts and the workspace currency. When any
 * transaction was converted from another currency, its original amount, currency and the
 * rate used are added as extra columns so the conversion can be checked.
 */
export function financeRecordsCsv(records: CashRecord[], currency: string): string {
  const converted = records.some((record) => record.original);
  const headers = ['row', 'date', 'description', 'category', 'type', 'amount', 'currency', ...(converted ? ['original_amount', 'original_currency', 'rate', 'rate_date', 'rate_source'] : [])];
  return formatCsv(headers, records.map((record) => [
    String(record.sourceRow), record.date, spreadsheetSafe(record.description), spreadsheetSafe(record.category), record.type, formatCashAmount(record.amount), currency,
    ...(converted ? (record.original
      ? [formatCashAmount(record.original.amount), record.original.currency, record.original.rate, record.original.rateDate, record.original.source]
      : ['', '', '', '', '']) : []),
  ]));
}

/** CSV of monthly cash in, cash out and net movement in decimal currency units. */
export function financeMonthlySummaryCsv(records: CashRecord[], currency: string): string {
  return formatCsv(['month', 'income', 'expenses', 'net', 'currency'],
    summarizeCash(records).map((month) => [month.month, formatCashAmount(month.income), formatCashAmount(month.expenses), formatCashAmount(month.net), currency]));
}
