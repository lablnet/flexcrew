import type { FinanceHoldingInput, FinanceImportTable } from '../../types/finance.js';
import { normalizeHolding } from './edits.js';
import { formatDecimal, parseDecimal, toMinorUnits } from './markets/decimal.js';
import { normalizeCurrency } from './markets/symbols.js';
import { FINANCE_MAX_HOLDINGS, HOLDING_QUANTITY_LIMITS } from './validation.js';

/**
 * Positions from a brokerage statement (CSV or spreadsheet export of "positions" or "holdings").
 * Column meaning is chosen by the user, starting from a guess; nothing is inferred silently.
 */

/** Column indexes in the selected sheet; -1 means not in the file. */
export interface HoldingsMapping {
  symbol: number;
  quantity: number;
  costBasis: number;
  currency: number;
  name: number;
  /** Used for rows without a currency column or value. Empty means the user must choose. */
  defaultCurrency: string;
}

export interface MappedHoldings {
  holdings: FinanceHoldingInput[];
  /** Source rows that were not positions (totals, cash lines, blank symbols), with the reason. */
  skipped: Array<{ row: number; reason: string }>;
  /** Symbols that appeared on several rows (lots) and were added together. */
  merged: string[];
}

const aliases: Record<'symbol' | 'quantity' | 'costBasis' | 'currency' | 'name', string[]> = {
  symbol: ['symbol', 'ticker', 'ticker symbol', 'instrument', 'security symbol', 'code'],
  quantity: ['quantity', 'qty', 'shares', 'units', 'position', 'amount held', 'shares held'],
  costBasis: ['cost basis', 'total cost', 'cost', 'book cost', 'book value', 'cost basis total', 'purchase value'],
  currency: ['currency', 'ccy', 'currency code', 'trade currency'],
  name: ['name', 'description', 'security', 'security name', 'instrument name', 'company'],
};

/** A first guess at the columns from common header names; every field stays editable. */
export function suggestHoldingsMapping(headers: string[]): HoldingsMapping {
  const normalized = headers.map((header) => header.toLowerCase().replace(/[_/\-().]/g, ' ').replace(/\s+/g, ' ').trim());
  const find = (names: string[]) => normalized.findIndex((header) => names.includes(header));
  return { symbol: find(aliases.symbol), quantity: find(aliases.quantity), costBasis: find(aliases.costBasis), currency: find(aliases.currency), name: find(aliases.name), defaultCurrency: '' };
}

/**
 * A statement number as an exact decimal string: currency symbols, spaces and comma thousands
 * grouping are removed. Decimal commas are never guessed, so "1,5" is refused rather than misread.
 */
export function statementNumber(value: string): string {
  const cleaned = value.trim().replace(/^[^\d-]+/, '').replace(/[^\d.,-]+$/, '').trim();
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) return cleaned.replace(/,/g, '');
  return cleaned;
}

/** Map a statement table to holdings, adding up lots of the same symbol. */
export function mapHoldingsImport(table: FinanceImportTable, mapping: HoldingsMapping): MappedHoldings {
  for (const field of ['symbol', 'quantity'] as const) {
    if (!Number.isInteger(mapping[field]) || mapping[field] < 0 || mapping[field] >= table.headers.length) throw new Error(`Choose the ${field} column.`);
  }
  const defaultCurrency = mapping.defaultCurrency ? normalizeCurrency(mapping.defaultCurrency) : '';
  const bySymbol = new Map<string, { holding: FinanceHoldingInput; quantity: bigint; scale: number; cost: number | undefined; costKnown: boolean; rows: number }>();
  const skipped: MappedHoldings['skipped'] = [];
  table.rows.forEach((cells, index) => {
    const row = index + 2;
    if (cells.every((cell) => !String(cell ?? '').trim())) return;
    const get = (column: number) => (column >= 0 ? String(cells[column] ?? '').trim() : '');
    const symbol = get(mapping.symbol);
    if (!symbol) return skipped.push({ row, reason: 'No symbol (often a total or cash line).' });
    const currencyText = get(mapping.currency) || defaultCurrency;
    if (!currencyText) return skipped.push({ row, reason: 'No currency. Choose a default currency for rows without one.' });
    try {
      const quantityText = statementNumber(get(mapping.quantity));
      if (quantityText.startsWith('-')) return skipped.push({ row, reason: 'Short positions (negative quantities) are not supported.' });
      const costText = mapping.costBasis >= 0 ? statementNumber(get(mapping.costBasis)) : '';
      const cost = costText ? toMinorUnits(parseDecimal(costText.replace(/^-/, ''), { maxScale: 8, allowZero: true })) : undefined;
      const holding = normalizeHolding({ symbol, name: get(mapping.name).slice(0, 120), quantity: quantityText, currency: currencyText, costBasis: cost });
      const quantity = parseDecimal(holding.quantity, HOLDING_QUANTITY_LIMITS);
      const existing = bySymbol.get(holding.symbol);
      if (!existing) {
        bySymbol.set(holding.symbol, { holding, quantity: quantity.units, scale: quantity.scale, cost, costKnown: cost !== undefined, rows: 1 });
        return;
      }
      if (existing.holding.currency !== holding.currency) return skipped.push({ row, reason: `${holding.symbol} appears in two currencies; keep one row per currency.` });
      // Add lots exactly: bring both quantities to the same scale before summing.
      const scale = Math.max(existing.scale, quantity.scale);
      existing.quantity = existing.quantity * 10n ** BigInt(scale - existing.scale) + quantity.units * 10n ** BigInt(scale - quantity.scale);
      existing.scale = scale;
      existing.costKnown = existing.costKnown && cost !== undefined;
      existing.cost = existing.costKnown ? (existing.cost ?? 0) + (cost ?? 0) : undefined;
      existing.rows++;
    } catch (error) {
      skipped.push({ row, reason: (error as Error).message });
    }
  });
  const holdings: FinanceHoldingInput[] = [];
  const merged: string[] = [];
  for (const entry of bySymbol.values()) {
    if (entry.rows > 1) merged.push(entry.holding.symbol);
    holdings.push(normalizeHolding({
      ...entry.holding,
      quantity: formatDecimal({ units: entry.quantity, scale: entry.scale }),
      costBasis: entry.costKnown ? entry.cost : undefined,
    }));
  }
  if (!holdings.length) throw new Error('No positions were found. Check the symbol and quantity columns.');
  if (holdings.length > FINANCE_MAX_HOLDINGS) throw new Error(`A workspace holds at most ${FINANCE_MAX_HOLDINGS} holdings; this statement has ${holdings.length}.`);
  return { holdings, skipped, merged };
}
