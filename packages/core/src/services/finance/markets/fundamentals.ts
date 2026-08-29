import type { CompanyFundamentals, EarningsReport } from '../../../types/financeMarkets.js';
import { decimalFromProviderNumber } from './decimal.js';
import { MarketDataError } from './errors.js';

/**
 * Shared reading rules for provider fundamentals. Providers send numbers as numbers or strings,
 * and use "None", "-" or empty strings for missing values; all of those become null.
 */

const MAX_DESCRIPTION = 600;
export const MAX_EARNINGS_REPORTS = 8;

/** A finite number, or null for anything missing or unreadable. */
export function providerNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim() || /^(none|null|n\/a|-)$/i.test(value.trim())) return null;
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

/** A decimal string kept as reported (e.g. EPS "2.10"), or null; negative values keep their sign. */
export function providerDecimal(value: unknown): string | null {
  const number = providerNumber(value);
  if (number === null) return null;
  try {
    const magnitude = decimalFromProviderNumber(Math.abs(number), 6);
    return number < 0 ? `-${magnitude}` : magnitude;
  } catch {
    // Values JavaScript writes in exponent form (1e-7) are not shown rather than failing the lookup.
    return null;
  }
}

/** A single-line text value, trimmed and cut to `max` characters; null when empty. */
export function providerText(value: unknown, max = 200): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\s+/g, ' ').trim();
  if (!text || /^(none|null|-)$/i.test(text)) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export const providerDescription = (value: unknown) => providerText(value, MAX_DESCRIPTION);

/** A ratio such as 0.0274 as a percentage rounded to two decimals (2.74). */
export function ratioPercent(value: unknown): number | null {
  const number = providerNumber(value);
  return number === null ? null : Math.round(number * 10_000) / 100;
}

/** The empty shape adapters fill in, so a part the plan does not cover simply stays null. */
export function emptyFundamentals(symbol: string, provider: string, fetchedAt: string): CompanyFundamentals {
  return {
    symbol, provider, fetchedAt, name: null, sector: null, industry: null, currency: null, description: null,
    marketCapitalization: null, peRatio: null, epsTtm: null, dividendYieldPercent: null, profitMarginPercent: null,
    week52High: null, week52Low: null, earnings: [], unavailable: [],
  };
}

/**
 * Run the parts of a fundamentals lookup independently. A part the plan does not cover (or that
 * has no data) is recorded in `unavailable`; a bad key, rate limit or outage still fails the
 * lookup. If no part succeeded, the most telling error is thrown.
 */
export async function collectParts(result: CompanyFundamentals, parts: Array<{ label: string; load: () => Promise<void> }>): Promise<CompanyFundamentals> {
  let succeeded = 0;
  let lastSoft: MarketDataError | null = null;
  for (const part of parts) {
    try {
      await part.load();
      succeeded++;
    } catch (error) {
      if (!(error instanceof MarketDataError) || !['plan_limited', 'not_found'].includes(error.code)) throw error;
      lastSoft = error;
      result.unavailable.push(error.code === 'plan_limited' ? `${part.label} is not included in your plan.` : `${part.label} is not available for ${result.symbol}.`);
    }
  }
  if (!succeeded) throw lastSoft ?? new MarketDataError('not_found', `No company details are available for ${result.symbol}.`);
  return result;
}

/** Keep the newest reports, most recent first. */
export function newestEarnings(reports: EarningsReport[]): EarningsReport[] {
  return reports.filter((report) => /^\d{4}-\d{2}-\d{2}$/.test(report.date)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, MAX_EARNINGS_REPORTS);
}
