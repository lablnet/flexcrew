import { detectCsvDelimiter, parseCsv } from './csv.js';

export interface TabularTable {
  sheet: string;
  headers: string[];
  rows: string[][];
}

export interface TabularPreview {
  source: string;
  tables: TabularTable[];
}

export interface TabularParseOptions {
  /** Maximum allowable file size in bytes. Defaults to 5 MB. */
  maxBytes?: number;
  /** Maximum number of sheets supported (for XLSX). Defaults to 20. */
  maxSheets?: number;
  /** Maximum number of rows allowed per sheet. Defaults to 20,000. */
  maxRowsPerSheet?: number;
  /** Maximum number of columns allowed per sheet. Defaults to 100. */
  maxColumnsPerSheet?: number;
}

function createTable(sheet: string, rows: string[][], maxCols: number, maxRows: number): TabularTable {
  const headers = rows.shift();
  if (!headers?.length || headers.every((cell) => !cell)) {
    throw new Error('The first row must contain column headers.');
  }
  if (headers.length > maxCols || rows.length > maxRows) {
    throw new Error(`Import supports up to ${maxCols} columns and ${maxRows.toLocaleString()} rows per sheet.`);
  }
  if (rows.some((row) => row.length > headers.length)) {
    throw new Error('A row has more cells than the header.');
  }
  return { sheet, headers, rows };
}

/**
 * Safely decodes CSV and XLSX tabular files without formula execution.
 * Enforces size limits, rejects formulas to prevent formula injection,
 * and normalizes date cells to ISO 8601 YYYY-MM-DD.
 */
export async function parseTabularFile(
  source: string,
  bytes: Uint8Array,
  options: TabularParseOptions = {}
): Promise<TabularPreview> {
  const maxBytes = options.maxBytes ?? 5_000_000;
  const maxSheets = options.maxSheets ?? 20;
  const maxRows = options.maxRowsPerSheet ?? 20_000;
  const maxCols = options.maxColumnsPerSheet ?? 100;

  if (!(bytes instanceof Uint8Array) || bytes.byteLength > maxBytes || !bytes.byteLength) {
    throw new Error(`Choose a non-empty file smaller than ${Math.round(maxBytes / 1_000_000)} MB.`);
  }

  // Handle CSV
  if (/\.csv$/i.test(source)) {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const delimiter = detectCsvDelimiter(text, [',', ';', '\t']);
    const rows = parseCsv(text, { delimiter });
    return { source, tables: [createTable('CSV', rows, maxCols, maxRows)] };
  }

  // Handle XLSX
  if (!/\.xlsx$/i.test(source)) {
    throw new Error('Choose a CSV or XLSX file.');
  }

  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(bytes) as any);

  if (workbook.worksheets.length > maxSheets) {
    throw new Error(`Workbooks support up to ${maxSheets} sheets.`);
  }

  const tables: TabularTable[] = [];
  for (const sheet of workbook.worksheets) {
    if (!sheet.rowCount) continue;
    if (sheet.rowCount > maxRows + 1 || sheet.columnCount > maxCols) {
      throw new Error(`Sheet exceeds ${maxRows.toLocaleString()} rows or ${maxCols} columns.`);
    }

    const rows: string[][] = [];
    for (let index = 1; index <= sheet.rowCount; index++) {
      const row = sheet.getRow(index);
      const cells: string[] = [];
      for (let column = 1; column <= sheet.columnCount; column++) {
        const cell = row.getCell(column);
        if (cell.type === ExcelJS.ValueType.Formula) {
          throw new Error(`Sheet ${sheet.name}, row ${index}: replace formulas with values before importing.`);
        }
        const value = cell.value;
        cells.push(value instanceof Date ? value.toISOString().slice(0, 10) : cell.text);
      }
      rows.push(cells);
    }
    tables.push(createTable(sheet.name, rows, maxCols, maxRows));
  }

  if (!tables.length) {
    throw new Error('Workbook has no data sheets.');
  }

  return { source, tables };
}

