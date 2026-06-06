import type {
  FieldTransformOp,
  FieldTransformRule,
  TemplateTransforms,
} from '../../../types/datahubTransforms.js';

/**
 * Deterministic Field Transformers and Cleaners.
 *
 * Normalizes scraped text immediately after extraction, before quality checks and storage.
 */

/**
 * Parses numeric values from messy formatted text (e.g., "$ 1,299.00 / mo", "€ 1.250,50", "45 miles", "(100)").
 */
export function parseNumber(
  value: unknown,
  decimalSeparator: '.' | ',' = '.'
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isNaN(value) ? null : value;
  const str = String(value).trim();
  if (!str) return null;

  const isAccountingNegative = /^\(.*\)$/.test(str);
  const hasNegativeSign = str.includes('-');
  const isNegative = isAccountingNegative || hasNegativeSign;

  if (decimalSeparator === ',') {
    // European style: 1.250,50 -> strip dots, replace comma with dot
    const cleaned = str.replace(/[^\d,]/g, '').replace(',', '.');
    if (!cleaned) return null;
    const num = parseFloat(cleaned);
    return Number.isNaN(num) ? null : isNegative ? -Math.abs(num) : num;
  }

  // Standard US / UK style: $ 1,299.00 / mo -> strip commas and letters, extract number with optional decimal dot
  const cleaned = str.replace(/,/g, '');
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = parseFloat(match[0]);
  return Number.isNaN(num) ? null : isNegative ? -Math.abs(num) : num;
}

/**
 * Trims leading/trailing whitespace and optionally collapses internal multiple spaces and newlines.
 */
export function stripWhitespace(value: unknown, collapseInternal = true): string {
  if (value === null || value === undefined) return '';
  const str = String(value).trim();
  return collapseInternal ? str.replace(/\s+/g, ' ') : str;
}

/**
 * Normalizes string to lowercase.
 */
export function toLowerCase(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).toLowerCase();
}

/**
 * Normalizes string to uppercase.
 */
export function toUpperCase(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value).toUpperCase();
}

/**
 * Extracts matching substring or regex capture group.
 */
export function regexExtract(
  value: unknown,
  pattern: string,
  group = 1
): string {
  if (value === null || value === undefined || !pattern) return '';
  const str = String(value);
  try {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    const regex = new RegExp(pattern);
    const match = str.match(regex);
    if (!match) return '';
    return match[group] !== undefined ? match[group] : match[0] ?? '';
  } catch {
    return str;
  }
}

/**
 * Performs literal or regex replacement on text.
 */
export function textReplace(
  value: unknown,
  pattern: string,
  replacement = '',
  isRegex = false
): string {
  if (value === null || value === undefined || !pattern) return value ? String(value) : '';
  const str = String(value);
  try {
    if (isRegex) {
      // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
      const regex = new RegExp(pattern, 'g');
      return str.replace(regex, replacement);
    }
    return str.replaceAll(pattern, replacement);
  } catch {
    return str;
  }
}

/**
 * Replaces null, undefined, or empty string values with a fallback default.
 */
export function defaultValue(value: unknown, fallback: unknown): unknown {
  if (value === null || value === undefined || value === '') {
    return fallback;
  }
  return value;
}

/**
 * Apply a single transform operation to a field value.
 */
export function applyFieldTransform(value: unknown, op: FieldTransformOp): unknown {
  switch (op.op) {
    case 'parse_number':
      return parseNumber(value, op.decimalSeparator);
    case 'strip_whitespace':
      return stripWhitespace(value, true);
    case 'lowercase':
      return toLowerCase(value);
    case 'uppercase':
      return toUpperCase(value);
    case 'regex_extract':
      return regexExtract(value, op.pattern ?? '', op.group ?? 1);
    case 'replace':
      return textReplace(value, op.pattern ?? '', op.replacement ?? '', op.isRegex ?? false);
    case 'default_value':
      return defaultValue(value, op.fallback);
    default:
      return value;
  }
}

/**
 * Sequentially applies a list of transform operations to a single field.
 */
export function transformFieldValue(
  value: unknown,
  transforms: FieldTransformOp[]
): unknown {
  let current = value;
  for (const op of transforms) {
    current = applyFieldTransform(current, op);
  }
  return current;
}

/**
 * Applies transform rules to a single record row.
 * Returns a new object without mutating the original row.
 */
export function transformRow(
  row: Record<string, unknown>,
  rules: FieldTransformRule[]
): Record<string, unknown> {
  const result = { ...row };
  for (const rule of rules) {
    if (Object.hasOwn(result, rule.field)) {
      result[rule.field] = transformFieldValue(result[rule.field], rule.transforms);
    }
  }
  return result;
}

/**
 * Applies field cleaning and normalization transforms across all rows.
 */
export function applyFieldTransforms(
  rows: Array<Record<string, unknown>>,
  config?: TemplateTransforms
): Array<Record<string, unknown>> {
  if (!config || !config.enabled || !config.rules || config.rules.length === 0) {
    return rows;
  }
  return rows.map((row) => transformRow(row, config.rules));
}

