import * as fs from 'fs';
import * as path from 'path';
import { formatCsv } from './csv.js';

export interface SpreadsheetWriteOptions {
  sheetName?: string;
  headers: string[];
  rows: Array<Array<string | number | boolean | null | undefined>>;
}

export interface SpreadsheetWriteResult {
  format: 'xlsx' | 'csv';
  path: string;
  rowCount: number;
  fallbackToCsv?: boolean;
}

/**
 * Unified writer for tabular spreadsheet files (XLSX or CSV).
 * Writes cleanly with exceljs when targeting XLSX, or falls back to RFC 4180 CSV
 * if exceljs is not installed or when targeting .csv files directly.
 */
export async function writeSpreadsheetFile(
  outputPath: string,
  options: SpreadsheetWriteOptions
): Promise<SpreadsheetWriteResult> {
  const { sheetName = 'Sheet1', headers, rows } = options;
  const targetDir = path.dirname(outputPath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  // Direct CSV write
  if (outputPath.toLowerCase().endsWith('.csv')) {
    const content = formatCsv(headers, rows as unknown[][]);
    fs.writeFileSync(outputPath, content, 'utf-8');
    return { format: 'csv', path: outputPath, rowCount: rows.length };
  }

  // Attempt XLSX write via ExcelJS
  try {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet(sheetName);

    sheet.addRow(headers);
    for (const row of rows) {
      sheet.addRow(row as any[]);
    }

    // Auto-fit column widths reasonably
    sheet.columns = headers.map((header, index) => {
      let maxLen = header.length;
      for (const row of rows) {
        const val = row[index];
        if (val != null) {
          maxLen = Math.max(maxLen, String(val).length);
        }
      }
      return { header, width: Math.min(Math.max(maxLen + 4, 12), 40) };
    });

    await workbook.xlsx.writeFile(outputPath);
    return { format: 'xlsx', path: outputPath, rowCount: rows.length };
  } catch {
    // Graceful fallback to CSV if ExcelJS is not available
    const csvPath = outputPath.replace(/\.xlsx?$/i, '.csv');
    const content = formatCsv(headers, rows as unknown[][]);
    fs.writeFileSync(csvPath, content, 'utf-8');
    return { format: 'csv', path: csvPath, rowCount: rows.length, fallbackToCsv: true };
  }
}

