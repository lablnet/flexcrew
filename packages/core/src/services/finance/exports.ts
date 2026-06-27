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

/** CSV of transactions with row IDs, decimal amounts and the workspace currency. */
export function financeRecordsCsv(records: CashRecord[], currency: string): string {
  return formatCsv(['row', 'date', 'description', 'category', 'type', 'amount', 'currency'],
    records.map((record) => [String(record.sourceRow), record.date, spreadsheetSafe(record.description), spreadsheetSafe(record.category), record.type, formatCashAmount(record.amount), currency]));
}

/** CSV of monthly cash in, cash out and net movement in decimal currency units. */
export function financeMonthlySummaryCsv(records: CashRecord[], currency: string): string {
  return formatCsv(['month', 'income', 'expenses', 'net', 'currency'],
    summarizeCash(records).map((month) => [month.month, formatCashAmount(month.income), formatCashAmount(month.expenses), formatCashAmount(month.net), currency]));
}
