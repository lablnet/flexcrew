import { FINANCE_CURRENCIES } from '../analysis.js';
import { isCalendarDate } from '../validation.js';
import { MarketDataError } from './errors.js';

/**
 * Ticker symbols come from users and the model, so they are reduced to a small, URL-safe
 * alphabet before any request is built: letters, digits and the separators exchanges use
 * (BRK.B, RDS-A, EUR/USD, LSE:VOD, ^GSPC).
 */
const SYMBOL_PATTERN = /^[A-Z0-9^][A-Z0-9.\-/:^=]{0,19}$/;

/** Upper-cased, trimmed symbol. Throws a MarketDataError for anything outside the pattern. */
export function normalizeSymbol(value: string): string {
  const symbol = value.trim().toUpperCase();
  if (!SYMBOL_PATTERN.test(symbol)) {
    throw new MarketDataError('invalid_input', `"${value.slice(0, 24)}" is not a valid ticker symbol.`);
  }
  return symbol;
}

/** A supported workspace currency code. */
export function normalizeCurrency(value: string): string {
  const currency = value.trim().toUpperCase();
  if (!FINANCE_CURRENCIES.some((supported) => supported === currency)) {
    throw new MarketDataError('invalid_input', `Supported currencies: ${FINANCE_CURRENCIES.join(', ')}.`);
  }
  return currency;
}

/** A YYYY-MM-DD calendar date that is not in the future (rates for future dates do not exist). */
export function normalizePastDate(value: string, today: string): string {
  if (!isCalendarDate(value)) throw new MarketDataError('invalid_input', 'Use a valid YYYY-MM-DD date.');
  if (value > today) throw new MarketDataError('invalid_input', 'Choose a date that is not in the future.');
  return value;
}
