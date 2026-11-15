/**
 * One CSV cell. Quotes values that contain a comma, quote, CR or LF (doubling quotes) and
 * prefixes cells a spreadsheet would read as a formula (`=`, `+`, `-`, `@`, tab, CR) with `'`.
 */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Joins cells into one CSV line. */
export const csvRow = (cells: readonly unknown[]): string => cells.map(csvCell).join(',');
