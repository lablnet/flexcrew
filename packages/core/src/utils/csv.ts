/**
 * Centralized, RFC 4180 compliant CSV / delimited-text parsing and formatting utilities.
 *
 * Provides symmetrical, zero-dependency parsing, delimiter auto-detection,
 * and robust escaping for commas, tabs, semicolons, quotes, and newlines.
 *
 * @author FlexCrew Core Team
 */

export interface ParseCsvOptions {
  /** Delimiter character, defaults to comma (','). */
  delimiter?: string;
  /** Whether to trim whitespace from unquoted fields. Defaults to true. */
  trim?: boolean;
}

/**
 * Parses CSV / delimited text into a 2D array of strings.
 * Fully supports RFC 4180 rules:
 * - Quoted fields with escaped quotes ("")
 * - Delimiters inside quotes
 * - Embedded line breaks (\n, \r\n) inside quotes
 * - Windows (\r\n) and Unix (\n) line breaks
 * - UTF-8 Byte Order Mark (BOM) stripping
 */
export function parseCsv(text: string, options: ParseCsvOptions = {}): string[][] {
  const delimiter = options.delimiter ?? ',';
  const trim = options.trim ?? true;

  // Strip leading UTF-8 BOM if present
  const cleanedText = text.replace(/^\uFEFF/, '');
  if (!cleanedText.length) return [];

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closed = false;

  const pushField = () => {
    row.push(trim && !closed ? field.trim() : field);
    field = '';
    closed = false;
  };

  for (let i = 0; i < cleanedText.length; i++) {
    const char = cleanedText[i];

    if (quoted) {
      if (char === '"' && cleanedText[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else {
        field += char;
      }
    } else if (char === delimiter) {
      pushField();
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && cleanedText[i + 1] === '\n') {
        i++;
      }
      pushField();
      rows.push(row);
      row = [];
    } else if (char === '"' && field.length === 0 && !closed) {
      quoted = true;
    } else {
      if (char === '"' || (closed && char.trim())) {
        throw new Error('Malformed CSV quoting.');
      }
      if (!closed) {
        field += char;
      }
    }
  }

  if (quoted) {
    throw new Error('Unclosed CSV quote.');
  }

  if (field.length || row.length || closed) {
    pushField();
    rows.push(row);
  }

  return rows;
}

/**
 * Auto-detects the most likely delimiter from a sample of delimited text.
 * Tests candidates against row-length consistency and column counts.
 */
export function detectCsvDelimiter(text: string, candidates = [',', ';', '\t', '|']): string {
  const sample = text.slice(0, 20000).replace(/^\uFEFF/, '');
  if (!sample.trim()) return ',';

  let bestDelimiter = ',';
  let bestScore = -1;

  for (const delimiter of candidates) {
    try {
      const rows = parseCsv(sample, { delimiter, trim: true });
      if (rows.length === 0) continue;
      const colCounts = rows.filter((r) => r.length > 0 && r.some((c) => c !== '')).map((r) => r.length);
      if (colCounts.length === 0) continue;

      const firstRowCols = colCounts[0];
      if (firstRowCols <= 1 && candidates.length > 1) continue;

      // Check how many rows match the first row's column count
      const consistentRows = colCounts.filter((count) => count === firstRowCols).length;
      const consistencyScore = consistentRows / colCounts.length;
      const score = firstRowCols * 10 + consistencyScore * 5;

      if (score > bestScore) {
        bestScore = score;
        bestDelimiter = delimiter;
      }
    } catch {
      // Syntax errors disqualify the candidate delimiter
      continue;
    }
  }

  return bestDelimiter;
}

/**
 * Escapes and formats a single value for safe inclusion in a delimited line.
 */
export function escapeCsvField(value: unknown, delimiter = ','): string {
  if (value === null || value === undefined) {
    return '';
  }

  let str: string;
  if (typeof value === 'object') {
    if (value instanceof Date) {
      str = value.toISOString();
    } else {
      str = JSON.stringify(value);
    }
  } else {
    str = String(value);
  }

  // Quote if contains delimiter, double quote, newline, or carriage return
  const needsQuotes =
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r');

  if (needsQuotes) {
    return `"${str.replace(/"/g, '""')}"`;
  }

  return str;
}

/**
 * Formats a single array of values into an escaped delimited line.
 */
export function formatCsvRow(row: unknown[], delimiter = ','): string {
  return row.map((cell) => escapeCsvField(cell, delimiter)).join(delimiter);
}

/**
 * Formats 2D tabular data (headers + rows) into a complete CSV string.
 */
export function formatCsv(headers: string[], rows: unknown[][], delimiter = ','): string {
  const lines: string[] = [];
  if (headers.length > 0) {
    lines.push(formatCsvRow(headers, delimiter));
  }
  for (const row of rows) {
    lines.push(formatCsvRow(row, delimiter));
  }
  return lines.join('\n');
}

/**
 * Formats an array of object records into a complete CSV string.
 * Columns can be explicitly provided or extracted from records.
 */
export function formatCsvRecords(
  records: Array<Record<string, unknown>>,
  delimiter = ',',
  columns?: string[]
): string {
  if (records.length === 0) return '';

  const headers =
    columns ??
    Array.from(
      records.reduce((acc, row) => {
        for (const key of Object.keys(row)) acc.add(key);
        return acc;
      }, new Set<string>())
    );

  const rows = records.map((record) => headers.map((key) => record[key]));
  return formatCsv(headers, rows, delimiter);
}

