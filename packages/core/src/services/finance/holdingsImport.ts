import type { FinanceHoldingInput, FinanceImportTable } from '../../types/finance.js';
import { normalizeHolding } from './edits.js';
import { formatDecimal, parseDecimal, toMinorUnits, type Decimal } from './markets/decimal.js';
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
 * A statement number as an exact decimal string, with "-" for negatives. Currency symbols and
 * codes, spaces and comma thousands grouping are removed. Brokers write negatives several ways,
 * "(1,234.00)", "1,234.00-" and the Unicode minus "−5", and all of them come back with a
 * leading "-". Decimal commas are never guessed, so "1,5" is refused rather than misread, and
 * anything else left over (for example "12%") is kept so it fails to parse.
 */
export function statementNumber(value: string): string {
  let text = value.trim().replace(/−/g, '-');
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1).trim();
  }
  // Currency signs or codes before the number, and letters (codes, "shares") after it.
  text = text.replace(/^[^\d.,-]+/, '').replace(/[a-zA-Z\s]+$/, '').trim();
  if (/-$/.test(text)) {
    negative = true;
    text = text.slice(0, -1).trim();
  }
  if (text.startsWith('-')) {
    negative = true;
    // "-$5": the currency sign can follow the minus.
    text = text.slice(1).replace(/^[^\d.,]+/, '').trim();
  }
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
  return negative && text ? `-${text}` : text;
}

/** Add two exact decimals. */
function addDecimals(left: Decimal, right: Decimal): Decimal {
  const scale = Math.max(left.scale, right.scale);
  return { units: left.units * 10n ** BigInt(scale - left.scale) + right.units * 10n ** BigInt(scale - right.scale), scale };
}

/** Map a statement table to holdings, adding up lots of the same symbol. */
export function mapHoldingsImport(table: FinanceImportTable, mapping: HoldingsMapping): MappedHoldings {
  for (const field of ['symbol', 'quantity'] as const) {
    if (!Number.isInteger(mapping[field]) || mapping[field] < 0 || mapping[field] >= table.headers.length) throw new Error(`Choose the ${field} column.`);
  }
  const defaultCurrency = mapping.defaultCurrency ? normalizeCurrency(mapping.defaultCurrency) : '';
  // Lots are summed as exact decimals (quantity and cost) and rounded once, at the end.
  const bySymbol = new Map<string, { holding: FinanceHoldingInput; quantity: Decimal; cost: Decimal | undefined; firstRow: number; rows: number }>();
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
      if (costText.startsWith('-')) return skipped.push({ row, reason: 'A negative total cost is not a position.' });
      const cost = costText ? parseDecimal(costText, { maxScale: 8, allowZero: true }) : undefined;
      const holding = normalizeHolding({ symbol, name: get(mapping.name).slice(0, 120), quantity: quantityText, currency: currencyText, costBasis: cost ? toMinorUnits(cost) : undefined });
      const quantity = parseDecimal(holding.quantity, HOLDING_QUANTITY_LIMITS);
      const existing = bySymbol.get(holding.symbol);
      if (!existing) {
        bySymbol.set(holding.symbol, { holding, quantity, cost, firstRow: row, rows: 1 });
        return;
      }
      if (existing.holding.currency !== holding.currency) return skipped.push({ row, reason: `${holding.symbol} appears in two currencies; keep one row per currency.` });
      existing.quantity = addDecimals(existing.quantity, quantity);
      // The total cost is known only when every lot has one.
      existing.cost = existing.cost && cost ? addDecimals(existing.cost, cost) : undefined;
      existing.rows++;
    } catch (error) {
      skipped.push({ row, reason: (error as Error).message });
    }
  });
  const holdings: FinanceHoldingInput[] = [];
  const merged: string[] = [];
  for (const entry of bySymbol.values()) {
    try {
      holdings.push(normalizeHolding({
        ...entry.holding,
        quantity: formatDecimal(entry.quantity),
        costBasis: entry.cost ? toMinorUnits(entry.cost) : undefined,
      }));
      if (entry.rows > 1) merged.push(entry.holding.symbol);
    } catch (error) {
      // Lots that are fine alone can add up past a limit; skip that symbol, not the whole file.
      skipped.push({ row: entry.firstRow, reason: `${entry.holding.symbol}: ${(error as Error).message}` });
    }
  }
  if (!holdings.length) throw new Error('No positions were found. Check the symbol and quantity columns.');
  if (holdings.length > FINANCE_MAX_HOLDINGS) throw new Error(`A workspace holds at most ${FINANCE_MAX_HOLDINGS} holdings; this statement has ${holdings.length}.`);
  return { holdings, skipped, merged };
}
