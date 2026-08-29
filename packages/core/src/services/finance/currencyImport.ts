import type { CashImport, CashRecord, MixedCashImport } from './analysis.js';
import { FINANCE_CURRENCIES } from './analysis.js';
import { findDuplicateRows, normalizeTransaction } from './edits.js';
import { convertMinorUnits, parseDecimal } from './markets/decimal.js';
import { MarketDataError } from './markets/errors.js';
import type { FxRate } from '../../types/financeMarkets.js';
import { validateFinanceTotals } from './planning.js';
import { FINANCE_MAX_RECORDS } from './validation.js';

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

type IncomingRow = CashRecord & { currency: string };

/**
 * Rebuild the rows the renderer sent back from whitelisted fields only, with the same rules as
 * manual edits. Anything else on a row (including a made-up `original`) is dropped.
 */
export function trustedMixedRows(value: unknown): IncomingRow[] {
  const records = (value as { records?: unknown } | null)?.records;
  if (!Array.isArray(records) || !records.length || records.length > FINANCE_MAX_RECORDS) {
    throw new MarketDataError('invalid_input', 'The import is empty or has too many rows.');
  }
  const rows = new Set<number>();
  return records.map((raw: Partial<IncomingRow>) => {
    const sourceRow = raw?.sourceRow;
    if (!Number.isSafeInteger(sourceRow) || (sourceRow as number) < 2 || rows.has(sourceRow as number)) throw new MarketDataError('invalid_input', 'The import has invalid row numbers.');
    rows.add(sourceRow as number);
    const currency = raw.currency;
    if (!FINANCE_CURRENCIES.some((supported) => supported === currency)) throw new MarketDataError('invalid_input', `Row ${sourceRow}: unsupported currency.`);
    try {
      const transaction = normalizeTransaction({ date: raw.date as string, description: raw.description as string, category: raw.category as string, type: raw.type as CashRecord['type'], amount: raw.amount as number });
      return { sourceRow: sourceRow as number, ...transaction, currency: currency as string };
    } catch (error) {
      throw new MarketDataError('invalid_input', `Row ${sourceRow}: ${(error as Error).message}`);
    }
  });
}

/**
 * Convert every row into `base`. Fetches one rate series per foreign currency, covering the
 * import's dates (plus a week before the first, for weekends, and never past today in UTC,
 * where the rate publisher's calendar is), and converts each amount exactly. Duplicates are
 * worked out here, on the rows as they were written, never taken from the renderer.
 */
export async function convertImportToCurrency(mixed: Pick<MixedCashImport, 'records'> | unknown, base: string, lookup: RateSeriesLookup, now: () => Date = () => new Date()): Promise<CashImport> {
  const incoming = trustedMixedRows(mixed);
  if (!FINANCE_CURRENCIES.some((currency) => currency === base)) throw new MarketDataError('invalid_input', 'Choose a supported workspace currency.');
  const today = now().toISOString().slice(0, 10);
  const series = new Map<string, FxRate[]>();
  for (const currency of new Set(incoming.map((record) => record.currency).filter((value) => value !== base))) {
    const dates = incoming.filter((record) => record.currency === currency).map((record) => record.date).sort();
    // A row dated today in a timezone ahead of UTC (or a future-dated row) must not ask for future rates.
    const to = dates.at(-1)! > today ? today : dates.at(-1)!;
    const from = shiftDate(dates[0] > to ? to : dates[0], -LOOKBACK_DAYS);
    series.set(currency, await lookup(currency, base, from, to));
  }
  const records: CashRecord[] = incoming.map(({ currency, ...record }) => {
    if (currency === base) return record;
    const rate = rateOnOrBefore(series.get(currency) ?? [], record.date);
    if (!rate) throw new MarketDataError('not_found', `Row ${record.sourceRow}: no published ${currency} to ${base} rate for ${record.date}.`);
    const amount = convertMinorUnits(record.amount, parseDecimal(rate.rate, { maxScale: 10 }));
    if (amount <= 0) throw new MarketDataError('invalid_input', `Row ${record.sourceRow}: ${currency} amount converts to less than one cent in ${base}.`);
    return { ...record, amount, original: { amount: record.amount, currency, rate: rate.rate, rateDate: rate.date, source: rate.provider } };
  });
  validateFinanceTotals(records);
  return { currency: base, records, duplicateRows: findDuplicateRows(records) };
}
