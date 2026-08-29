import { decimalFromProviderNumber, formatDecimal, parseDecimal } from './decimal.js';
import { MarketDataError } from './errors.js';

/** Prices keep up to 8 decimals (fractional crypto prices need them). */
export const PRICE_SCALE = 8;

/**
 * A provider price as an exact positive decimal string. A zero, negative or non-numeric price
 * (for example a delisted symbol) is an invalid answer for that symbol, never a value of zero.
 */
export function providerPrice(value: unknown, provider: string): string {
  try {
    const text = decimalFromProviderNumber(value, PRICE_SCALE);
    parseDecimal(text, { maxScale: PRICE_SCALE, maxIntegerDigits: 15 });
    return text;
  } catch {
    throw new MarketDataError('invalid_response', `${provider} sent a price that is not a positive number.`);
  }
}

/**
 * Some exchanges quote in a currency's minor unit: London prices in pence ("GBp" or "GBX"),
 * Johannesburg in cents ("ZAc"), Tel Aviv in agorot ("ILA"). These are converted to the major
 * currency by dividing the price by 100, exactly; upper-casing "GBp" to "GBP" instead would
 * value a holding 100 times too high.
 */
const MINOR_UNIT_CURRENCIES: Readonly<Record<string, string>> = { GBp: 'GBP', GBX: 'GBP', ZAc: 'ZAR', ILA: 'ILS' };

/** The major currency code and the price in it, for a currency the provider reported. */
export function majorUnitPrice(currency: string | undefined, price: string): { currency?: string; price: string } {
  if (!currency) return { price };
  const raw = currency.trim();
  const major = MINOR_UNIT_CURRENCIES[raw];
  if (!major) return { currency: raw.toUpperCase(), price };
  const decimal = parseDecimal(price, { maxScale: PRICE_SCALE + 2, maxIntegerDigits: 15 });
  return { currency: major, price: formatDecimal({ units: decimal.units, scale: decimal.scale + 2 }) };
}
