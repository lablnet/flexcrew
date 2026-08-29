import { validateMixedCashRows, type CashImport, type MixedCashImport } from './analysis.js';
import { validateFinanceTotals } from './planning.js';
import { parseFormattedDate } from '../../utils/dateTime.js';
import type { FinanceImportTable, FinanceMapping } from '../../types/finance.js';

const aliases: Record<keyof Pick<FinanceMapping, 'date' | 'description' | 'category' | 'amount' | 'type' | 'currency'>, string[]> = {
  date: ['date', 'transaction date', 'posted date', 'posting date'],
  description: ['description', 'memo', 'details', 'merchant', 'narrative'],
  category: ['category', 'expense category', 'account'],
  amount: ['amount', 'transaction amount', 'value', 'total'],
  type: ['type', 'transaction type', 'direction', 'credit debit'],
  currency: ['currency', 'currency code', 'ccy'],
};

export function suggestFinanceMapping(headers: string[]): FinanceMapping {
  const normalized = headers.map((header) => header.toLowerCase().replace(/[_/\-]/g, ' ').trim());
  const mapping = Object.fromEntries(Object.entries(aliases).map(([field, names]) => [field, normalized.findIndex((header) => names.includes(header))])) as Pick<FinanceMapping, keyof typeof aliases>;
  return { ...mapping, defaultCurrency: 'USD', direction: mapping.type >= 0 ? 'type' : 'signed', dateFormat: 'iso' };
}

/** Explicit mappings and date conventions avoid guessing the meaning of financial columns. */
export function mapFinanceImport(table: FinanceImportTable, mapping: FinanceMapping): CashImport {
  const mixed = mapFinanceImportRows(table, mapping);
  if (mixed.currencies.length > 1) {
    const second = mixed.records.find((record) => record.currency !== mixed.records[0].currency)!;
    throw new Error(`Source row ${second.sourceRow}: Import one currency at a time.`);
  }
  return { currency: mixed.currencies[0], records: mixed.records.map(({ currency: _currency, ...record }) => record), duplicateRows: mixed.duplicateRows };
}

/**
 * Map an import whose rows may be in several currencies; each record keeps its currency so the
 * host can convert it (see currencyImport.ts). Same rules and limits as `mapFinanceImport`.
 */
export function mapFinanceImportRows(table: FinanceImportTable, mapping: FinanceMapping): MixedCashImport {
  for (const field of ['date', 'amount'] as const) {
    if (!Number.isInteger(mapping[field]) || mapping[field] < 0 || mapping[field] >= table.headers.length) throw new Error(`Choose the ${field} column.`);
  }
  if (mapping.direction === 'type' && mapping.type < 0) throw new Error('Choose a type column or use signed amounts.');
  const mappedRows: string[][] = [];
  const sourceRows: number[] = [];
  table.rows.forEach((row, index) => {
    if (row.every((cell) => !cell.trim())) return;
    const get = (field: keyof typeof aliases) => row[mapping[field]]?.trim() ?? '';
    const sourceRow = index + 2;
    try {
      let amount = get('amount');
      // Allow standard comma thousands grouping, but never guess a decimal comma.
      if (/^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(amount)) amount = amount.replace(/,/g, '');
      let type: string;
      if (mapping.direction === 'signed') {
        type = amount.startsWith('-') ? 'expense' : 'income';
        amount = amount.replace(/^[+-]/, '');
      } else {
        const value = get('type').toLowerCase();
        type = ['income', 'credit', 'deposit', 'inflow'].includes(value) ? 'income'
          : ['expense', 'debit', 'withdrawal', 'outflow'].includes(value) ? 'expense' : value;
      }
      mappedRows.push([
        parseFormattedDate(get('date'), mapping.dateFormat),
        get('description'),
        get('category') || 'Uncategorized',
        type,
        amount,
        get('currency') || mapping.defaultCurrency,
      ]);
      sourceRows.push(sourceRow);
    } catch (error) { throw new Error(`Source row ${sourceRow}: ${(error as Error).message}`); }
  });
  let result: MixedCashImport;
  try {
    result = validateMixedCashRows(['date', 'description', 'category', 'type', 'amount', 'currency'], mappedRows);
  }
  catch (error) {
    const message = (error as Error).message.replace(/Row (\d+):/, (_, row) => `Source row ${sourceRows[Number(row) - 2] ?? row}:`);
    throw new Error(message);
  }
  result.records = result.records.map((record, index) => ({ ...record, sourceRow: sourceRows[index] }));
  result.duplicateRows = result.duplicateRows.map((row) => sourceRows[row - 2]);
  for (const record of result.records) {
    if (record.description.length > 2000 || record.category.length > 200) throw new Error(`Source row ${record.sourceRow}: description exceeds 2,000 characters or category exceeds 200 characters.`);
  }
  validateFinanceTotals(result.records);
  return result;
}
