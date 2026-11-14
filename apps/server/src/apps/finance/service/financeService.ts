import { ApiError } from '../../../core/errors/ApiError.js';
import { fetchHistory, stooqSymbol } from './marketData.js';

const PRICE_CONCURRENCY = 5;
const FX_BASES = ['USD', 'EUR', 'GBP'] as const;
export type FxBase = (typeof FX_BASES)[number];

/** Currency a Stooq quote is in, from the symbol's market suffix. Null when it is not known for sure (such quotes are never applied). */
const SUFFIX_CURRENCY: Record<string, string> = { us: 'USD', de: 'EUR', fr: 'EUR', nl: 'EUR', it: 'EUR', es: 'EUR', jp: 'JPY' };
export function quoteCurrency(symbol: string): string | null {
  const code = stooqSymbol(symbol);
  if (!code || code.startsWith('^')) return null;
  const suffix = code.split('.').pop() ?? '';
  return SUFFIX_CURRENCY[suffix] ?? null;
}

/** Frankfurter rates for `base`. Never invents numbers: an upstream failure is a 502. */
export async function fetchFxRates(fetchImpl: typeof fetch, base: FxBase): Promise<{ base: FxBase; date: string | null; rates: Record<string, number> }> {
  try {
    const response = await fetchImpl(`https://api.frankfurter.app/latest?from=${base}`, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error('upstream');
    const data = (await response.json()) as { date?: string; rates?: Record<string, number> };
    if (!data.rates || typeof data.rates !== 'object') throw new Error('upstream');
    return { base, date: data.date ?? null, rates: { ...data.rates, [base]: 1 } };
  } catch {
    throw new ApiError('Exchange rates are unavailable right now. Try again later.', 502, 'fx_unavailable');
  }
}

export interface PriceRefreshStore {
  holdings(userId: string): Promise<Array<{ id: string; symbol: string; currency: string }>>;
  setPrice(userId: string, id: string, price: number): Promise<void>;
}

/**
 * Sets each holding's price to the latest close, but only when the quote's currency is known and equals the
 * holding's currency. Everything else is returned in `missing` and left untouched. At most 5 lookups run at once.
 */
export async function refreshPrices(store: PriceRefreshStore, fetchImpl: typeof fetch, userId: string): Promise<string[]> {
  const rows = await store.holdings(userId);
  const missing: string[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < rows.length) {
      const row = rows[next++]!;
      const quoted = quoteCurrency(row.symbol);
      if (!quoted || quoted !== row.currency.toUpperCase()) { missing.push(row.symbol); continue; }
      const last = (await fetchHistory(fetchImpl, row.symbol, 2).catch(() => [])).at(-1);
      if (!last) { missing.push(row.symbol); continue; }
      await store.setPrice(userId, row.id, last.close);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PRICE_CONCURRENCY, rows.length) }, worker));
  return missing.sort();
}
