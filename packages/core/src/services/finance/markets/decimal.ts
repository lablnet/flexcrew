/**
 * Exact decimal arithmetic for market prices, quantities and exchange rates.
 *
 * Values are held as a BigInt of units plus a scale (value = units / 10^scale), so
 * multiplying a quantity by a price never goes through floating point. Results that become
 * money are rounded once, half away from zero, to integer minor units (100 = 1.00).
 */

export interface Decimal {
  units: bigint;
  scale: number;
}

export interface DecimalLimits {
  /** Most digits allowed after the decimal point. */
  maxScale: number;
  /** Most digits allowed before the decimal point. Defaults to 15. */
  maxIntegerDigits?: number;
  /** Zero is rejected unless allowed (a zero price or quantity is almost always a mistake). */
  allowZero?: boolean;
}

/** Digits, optionally a point and more digits. Fixed, so no regex is ever built from arguments. */
const DECIMAL_PATTERN = /^(\d+)(?:\.(\d+))?$/;

/** Parse a non-negative decimal string such as "12", "0.5" or "243.4700". Throws on anything else. */
export function parseDecimal(text: string, limits: DecimalLimits): Decimal {
  const integerDigits = limits.maxIntegerDigits ?? 15;
  const match = DECIMAL_PATTERN.exec(text.trim());
  // Digit counts are checked here rather than in the pattern.
  if (!match || match[1].length > integerDigits || (match[2] ?? '').length > limits.maxScale) {
    throw new Error(`Use a positive number with at most ${limits.maxScale} decimal places.`);
  }
  const fraction = match[2] ?? '';
  const value = { units: BigInt(match[1] + fraction), scale: fraction.length };
  if (value.units === 0n && !limits.allowZero) throw new Error('The number must be greater than zero.');
  return value;
}

/** True when `text` parses with the given limits. */
export function isDecimal(text: string, limits: DecimalLimits): boolean {
  try {
    parseDecimal(text, limits);
    return true;
  } catch {
    return false;
  }
}

/** Canonical text for a decimal, keeping its scale ("1.50" stays "1.50"). */
export function formatDecimal(value: Decimal): string {
  const digits = value.units.toString().padStart(value.scale + 1, '0');
  if (value.scale === 0) return digits;
  return `${digits.slice(0, -value.scale)}.${digits.slice(-value.scale)}`;
}

/**
 * Convert a provider's JSON number (for example 276.99) to an exact decimal string.
 * Rejects exponent notation and non-finite values rather than guessing their digits.
 */
export function decimalFromProviderNumber(value: unknown, maxScale: number): string {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error('Provider returned a value that is not a plain decimal number.');
  const [whole, fraction = ''] = text.split('.');
  // Providers pad prices (e.g. "243.4700"); digits beyond maxScale are rounded once here.
  if (fraction.length <= maxScale) return text;
  return formatDecimal(roundToScale({ units: BigInt(whole + fraction), scale: fraction.length }, maxScale));
}

/** Round half away from zero to a smaller scale. */
export function roundToScale(value: Decimal, scale: number): Decimal {
  if (scale >= value.scale) return { units: value.units * 10n ** BigInt(scale - value.scale), scale };
  return { units: divideRounded(value.units, 10n ** BigInt(value.scale - scale)), scale };
}

/** Multiply two decimals exactly. */
export function multiplyDecimals(left: Decimal, right: Decimal): Decimal {
  return { units: left.units * right.units, scale: left.scale + right.scale };
}

/**
 * Money value in integer minor units of `quantity * price`, rounded half away from zero.
 * Throws when the result is beyond Number.MAX_SAFE_INTEGER so totals never lose cents.
 */
export function toMinorUnits(value: Decimal): number {
  const minor = divideRounded(value.units * 100n, 10n ** BigInt(value.scale));
  return safeMinorUnits(minor);
}

/** Minor units of `amountMinor` (in one currency) converted at `rate` into another currency. */
export function convertMinorUnits(amountMinor: number, rate: Decimal): number {
  if (!Number.isSafeInteger(amountMinor)) throw new Error('Amount must be integer minor units.');
  const sign = amountMinor < 0 ? -1n : 1n;
  const magnitude = BigInt(Math.abs(amountMinor)) * rate.units;
  return safeMinorUnits(sign * divideRounded(magnitude, 10n ** BigInt(rate.scale)));
}

/** The decimal as a JavaScript number, for statistics only (returns, volatility). Never for money. */
export function decimalToNumber(value: Decimal): number {
  return Number(formatDecimal(value));
}

function divideRounded(numerator: bigint, denominator: bigint): bigint {
  const negative = numerator < 0n;
  const magnitude = negative ? -numerator : numerator;
  const quotient = magnitude / denominator;
  const rounded = (magnitude % denominator) * 2n >= denominator ? quotient + 1n : quotient;
  return negative ? -rounded : rounded;
}

function safeMinorUnits(value: bigint): number {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('Value exceeds the supported range.');
  }
  return Number(value);
}
