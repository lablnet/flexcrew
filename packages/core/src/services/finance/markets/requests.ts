import { z } from 'zod';
import type { FinanceHolding } from '../../../types/finance.js';
import type { MarketDataErrorCode } from '../../../types/financeMarkets.js';
import { normalizeHolding } from '../edits.js';
import { FINANCE_MAX_HOLDINGS } from '../validation.js';
import { MarketDataError } from './errors.js';
import { MAX_HISTORY_DAYS } from './service.js';
import { normalizeCurrency, normalizeSymbol } from './symbols.js';

/**
 * Validation for market requests that arrive from the desktop renderer. The renderer is
 * untrusted, so holdings are re-normalized with the edit service rules before any lookup.
 */

const portfolioRequest = z.object({
  currency: z.string().max(3),
  /** The user pressed Refresh: reuse only very recent answers. */
  refresh: z.boolean().optional(),
  holdings: z.array(z.object({ id: z.string().uuid() }).passthrough()).max(FINANCE_MAX_HOLDINGS),
});

const riskRequest = z.object({
  symbol: z.string().max(24),
  days: z.number().int().min(2).max(MAX_HISTORY_DAYS),
});

export function parsePortfolioRequest(raw: unknown): { holdings: FinanceHolding[]; currency: string; refresh: boolean } {
  const parsed = portfolioRequest.safeParse(raw);
  if (!parsed.success) throw new MarketDataError('invalid_input', 'The portfolio request is not valid.');
  try {
    const holdings = parsed.data.holdings.map((value) => ({ id: value.id, ...normalizeHolding(value as unknown as FinanceHolding) }));
    return { holdings, currency: normalizeCurrency(parsed.data.currency), refresh: parsed.data.refresh === true };
  } catch (error) {
    throw new MarketDataError('invalid_input', (error as Error).message);
  }
}

export function parseRiskRequest(raw: unknown): { symbol: string; days: number } {
  const parsed = riskRequest.safeParse(raw);
  if (!parsed.success) throw new MarketDataError('invalid_input', 'The risk request is not valid.');
  return { symbol: normalizeSymbol(parsed.data.symbol), days: parsed.data.days };
}

/** A single symbol from the renderer, normalized before any lookup. */
export function parseSymbolRequest(raw: unknown): string {
  const parsed = z.object({ symbol: z.string().max(24) }).safeParse(raw);
  if (!parsed.success) throw new MarketDataError('invalid_input', 'The request is not valid.');
  return normalizeSymbol(parsed.data.symbol);
}

/** A result the renderer can branch on (for example to offer "Open Settings") without parsing error text. */
export type MarketOutcome<T> = { ok: true; value: T } | { ok: false; code: MarketDataErrorCode; message: string };

/** Run a market lookup, turning a MarketDataError into a failed outcome. Other errors propagate. */
export async function marketOutcome<T>(work: () => Promise<T> | T): Promise<MarketOutcome<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof MarketDataError) return { ok: false, code: error.code, message: error.message };
    throw error;
  }
}
