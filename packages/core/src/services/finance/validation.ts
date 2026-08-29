/**
 * Limits and formats shared by every place that accepts Finance data (store, edit service,
 * agent tools, importer), so the rules are defined exactly once.
 */

export const FINANCE_MAX_RECORDS = 20_000;
export const FINANCE_MAX_BUDGETS = 2_000;
export const FINANCE_MAX_SCENARIOS = 50;
export const FINANCE_MAX_HOLDINGS = 200;

/** Holding quantities: whole or fractional units (fractional shares, crypto) up to 8 decimals. */
export const HOLDING_QUANTITY_LIMITS = { maxScale: 8, maxIntegerDigits: 12 } as const;

/** A calendar month, YYYY-MM. */
export const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** True for a real calendar date written as YYYY-MM-DD (rejects 2026-02-31). */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
