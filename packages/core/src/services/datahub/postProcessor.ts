/**
 * Deterministic post-processor and data cleaner for StepWright raw extractions.
 *
 * Cleans extracted strings into typed values (numbers, currencies, ISO dates, text)
 * without calling an LLM.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */

export class DataHubPostProcessor {
  /**
   * Parse a raw currency/price string into a clean float.
   * e.g. "$1,299.95", "EUR 45.00", "120 €" -> 1299.95, 45.00, 120.00
   */
  static cleanNumber(val: unknown): number | null {
    if (typeof val === 'number') return val;
    if (typeof val !== 'string') return null;

    const cleaned = val.replace(/[^0-9.-]/g, '');
    const num = parseFloat(cleaned);
    return isNaN(num) ? null : num;
  }

  /**
   * Normalize date strings into ISO 8601 YYYY-MM-DD.
   */
  static cleanDate(val: unknown): string | null {
    if (!val || typeof val !== 'string') return null;
    const d = new Date(val.trim());
    if (isNaN(d.getTime())) return val.trim();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  /**
   * Clean general text (collapse spaces, trim, strip newlines).
   */
  static cleanText(val: unknown): string {
    if (val === null || val === undefined) return '';
    return String(val).replace(/\s+/g, ' ').trim();
  }

  /**
   * Clean a full record based on a column schema definition.
   */
  static normalizeRecord(
    record: Record<string, unknown>,
    schema?: Record<string, 'string' | 'number' | 'boolean' | 'date'>
  ): Record<string, unknown> {
    const cleaned: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(record)) {
      const type = schema?.[key] ?? 'string';

      if (type === 'number') {
        cleaned[key] = this.cleanNumber(value) ?? value;
      } else if (type === 'date') {
        cleaned[key] = this.cleanDate(value) ?? value;
      } else if (type === 'boolean') {
        cleaned[key] = typeof value === 'boolean' ? value : String(value).toLowerCase() === 'true';
      } else {
        cleaned[key] = this.cleanText(value);
      }
    }

    return cleaned;
  }

  /**
   * Normalize an array of extracted rows.
   */
  static normalizeRows(
    rows: Array<Record<string, unknown>>,
    schema?: Record<string, 'string' | 'number' | 'boolean' | 'date'>
  ): Array<Record<string, unknown>> {
    return rows.map((r) => this.normalizeRecord(r, schema));
  }
}
