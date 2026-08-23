import type { CashImport, CashRecord, MixedCashImport } from './analysis.js';
import { FINANCE_CURRENCIES } from './analysis.js';
import { convertMinorUnits, parseDecimal } from './markets/decimal.js';
import { MarketDataError } from './markets/errors.js';
import type { FxRate } from '../../types/financeMarkets.js';
import { validateFinanceTotals } from './planning.js';
import { isCalendarDate } from './validation.js';

/**
 * Turn an import with rows in several currencies into a single-currency workspace import.
 * Every foreign row is converted at the published rate for its own date (or the last
 * business day before it, since rates are not published on weekends and holidays), and keeps
 * its original amount, currency, rate and rate date. No rate is ever estimated: a row without
 * a published rate stops the conversion with the reason.
 */

/** Daily rates for one currency pair, oldest first, as returned by MarketDataService.fxSeries. */
export type RateSeriesLookup = (currency: string, base: string, from: string, to: string) => Promise<FxRate[]>;

/** Rates are published on business days only, so look back this far for the previous one. */
const LOOKBACK_DAYS = 7;

const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The latest rate published on or before `date`, from a series sorted oldest first. */
export function rateOnOrBefore(series: FxRate[], date: string): FxRate | null {
  let found: FxRate | null = null;
  for (const rate of series) {
    if (rate.date > date) break;
    found = rate;
  }
  return found && shiftDate(found.date, LOOKBACK_DAYS) >= date ? found : null;
}

/** Validate what the renderer sends back before converting it (the renderer is untrusted). */
export function assertMixedImport(value: MixedCashImport): void {
  if (!value || !Array.isArray(value.records) || !value.records.length || value.records.length > 20_000) throw new Error('The import is empty or too large.');
  const rows = new Set<number>();
  for (const record of value.records) {
    if (!Number.isSafeInteger(record?.sourceRow) || record.sourceRow < 2 || rows.has(record.sourceRow)) throw new Error('The import has invalid row numbers.');
    rows.add(record.sourceRow);
    if (!isCalendarDate(record.date)) throw new Error(`Row ${record.sourceRow}: invalid date.`);
    if (!Number.isSafeInteger(record.amount) || record.amount <= 0) throw new Error(`Row ${record.sourceRow}: invalid amount.`);
    if (record.type !== 'income' && record.type !== 'expense') throw new Error(`Row ${record.sourceRow}: invalid type.`);
    if (typeof record.description !== 'string' || record.description.length > 2000 || typeof record.category !== 'string' || !record.category || record.category.length > 200) throw new Error(`Row ${record.sourceRow}: invalid text.`);
    if (!FINANCE_CURRENCIES.some((currency) => currency === record.currency)) throw new Error(`Row ${record.sourceRow}: unsupported currency.`);
  }
}

/**
 * Convert every row into `base`. Fetches one rate series per foreign currency, covering the
 * import's dates (plus a week before the first, for weekends), and converts each amount exactly.
 */
export async function convertImportToCurrency(mixed: MixedCashImport, base: string, lookup: RateSeriesLookup): Promise<CashImport> {
  assertMixedImport(mixed);
  if (!FINANCE_CURRENCIES.some((currency) => currency === base)) throw new Error('Choose a supported workspace currency.');
  const series = new Map<string, FxRate[]>();
  for (const currency of new Set(mixed.records.map((record) => record.currency).filter((value) => value !== base))) {
    const dates = mixed.records.filter((record) => record.currency === currency).map((record) => record.date).sort();
    series.set(currency, await lookup(currency, base, shiftDate(dates[0], -LOOKBACK_DAYS), dates.at(-1)!));
  }
  const records: CashRecord[] = mixed.records.map(({ currency, ...record }) => {
    if (currency === base) return record;
    const rate = rateOnOrBefore(series.get(currency) ?? [], record.date);
    if (!rate) throw new MarketDataError('not_found', `Row ${record.sourceRow}: no published ${currency} to ${base} rate for ${record.date}.`);
    const amount = convertMinorUnits(record.amount, parseDecimal(rate.rate, { maxScale: 10 }));
    if (amount <= 0) throw new Error(`Row ${record.sourceRow}: ${currency} amount converts to less than one cent in ${base}.`);
    return { ...record, amount, original: { amount: record.amount, currency, rate: rate.rate, rateDate: rate.date, source: rate.provider } };
  });
  validateFinanceTotals(records);
  // Duplicates are judged on the rows as imported (same currency and original amount).
  return { currency: base, records, duplicateRows: [...mixed.duplicateRows] };
}
