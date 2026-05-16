import { addSummarySheet, addDatasetSheet, addChangesSheet } from './excelWorkbook.js';
import { getRecordColumns } from './recordColumns.js';
import * as fs from 'fs';
import * as path from 'path';
import { DatasetDiffResult, ExportFormat } from '../../types/datahub.js';

/**
 * Deliverable Export Service for DataHub.
 *
 * Generates rich multi-sheet Excel (.xlsx) workbooks, CSV, and TSV files.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DataHubExportService {
  /**
   * Export dataset items to XLSX with Summary & Insights, Full Data, and Diff Sheets.
   */
  static async exportToXlsx(
    outputPath: string,
    datasetName: string,
    rows: Array<Record<string, unknown>>,
    diff?: DatasetDiffResult
  ): Promise<string> {
    // The self-contained build avoids ExcelJS's CommonJS dependency on ESM-only uuid.
    // @ts-expect-error ExcelJS only declares its root entry point.
    const ExcelJS = (await import('exceljs/dist/exceljs.js')).default;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'FlexCrew DataHub';
    workbook.created = new Date();

    addSummarySheet(workbook, datasetName, rows.length, diff);
    addDatasetSheet(workbook, rows);
    addChangesSheet(workbook, diff);

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(await workbook.xlsx.writeBuffer()));
    return outputPath;
  }

  /**
   * Export dataset to CSV or TSV string / file.
   */
  static exportToDelimited(
    outputPath: string,
    rows: Array<Record<string, unknown>>,
    delimiter: ',' | '\t' = ','
  ): string {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    if (rows.length === 0) {
      fs.writeFileSync(outputPath, '');
      return outputPath;
    }

    const headers = getRecordColumns(rows);
    const lines = [
      headers.map((header) => escapeDelimitedValue(header, delimiter)).join(delimiter),
    ];
    for (const row of rows) {
      lines.push(
        headers.map((header) => escapeDelimitedValue(row[header], delimiter)).join(delimiter)
      );
    }

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');
    return outputPath;
  }

  /**
   * Export to the requested format.
   */
  static async exportDataset(
    format: ExportFormat,
    outputPath: string,
    datasetName: string,
    rows: Array<Record<string, unknown>>,
    diff?: DatasetDiffResult
  ): Promise<string> {
    if (format === 'xlsx') {
      return this.exportToXlsx(outputPath, datasetName, rows, diff);
    }
    if (format === 'tsv') {
      return this.exportToDelimited(outputPath, rows, '\t');
    }
    if (format === 'json') {
      fs.mkdirSync(path.dirname(outputPath), { recursive: true });
      fs.writeFileSync(outputPath, JSON.stringify(rows, null, 2), 'utf-8');
      return outputPath;
    }
    // Default CSV
    return this.exportToDelimited(outputPath, rows, ',');
  }
}

/** Export all persisted rows from the latest successful run and reject an empty dataset. */
export async function exportDatasetToFile(
  datasetId: string,
  format: ExportFormat,
  outputDir: string
): Promise<string> {
  const { getDatasetStore } = await import('./datasetStore.js');
  const store = getDatasetStore();
  const dataset = store.getDataset(datasetId);
  if (!dataset) {
    throw new Error(`Dataset with id ${datasetId} not found.`);
  }

  const items = store.getAllItems(datasetId);
  if (!items.length)
    throw new Error(
      'This dataset has no extracted records to export. Fix and rerun the template first.'
    );
  const rows = items.map((i) => i.data);
  const filename = `${dataset.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}_export.${format}`;
  const outPath = path.join(outputDir, filename);

  return DataHubExportService.exportDataset(format, outPath, dataset.name, rows);
}

/** Escape delimiters, quotes, and either newline convention in headers and values. */
export function escapeDelimitedValue(value: unknown, delimiter: string): string {
  const text = value === null || value === undefined ? '' : String(value);
  return text.includes(delimiter) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
