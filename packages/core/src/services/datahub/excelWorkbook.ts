import type { Workbook, Worksheet } from 'exceljs';
import type { DatasetDiffResult } from '../../types/datahub.js';
import type { ChangedRecord } from '../../types/datahubComparison.js';
import { getRecordColumns } from './recordColumns.js';

/** Apply the same readable header font/fill to every export worksheet. */
function styleHeader(sheet: Worksheet, color: string): void {
  sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: color } };
}

/** Add record counts and optional change insights without owning file output. */
export function addSummarySheet(
  workbook: Workbook,
  datasetName: string,
  rowCount: number,
  diff?: DatasetDiffResult
): void {
  // --- Sheet 1: Summary & Insights ---
  const summarySheet = workbook.addWorksheet('Summary & Insights', {
    views: [{ showGridLines: true }],
  });

  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 25 },
    { header: 'Value', key: 'value', width: 50 },
  ];

  summarySheet.addRow({ metric: 'Dataset Name', value: datasetName });
  summarySheet.addRow({ metric: 'Total Records', value: rowCount });
  summarySheet.addRow({ metric: 'Exported Date', value: new Date().toISOString() });

  if (diff) {
    summarySheet.addRow({ metric: 'New Items Added', value: diff.addedCount });
    summarySheet.addRow({ metric: 'Items Removed', value: diff.removedCount });
    summarySheet.addRow({ metric: 'Items Modified', value: diff.modifiedCount });
    summarySheet.addRow({ metric: '', value: '' });
    summarySheet.addRow({ metric: 'Insights & Deltas', value: '' });

    for (const bullet of diff.summary) {
      summarySheet.addRow({ metric: '•', value: bullet });
    }
  }

  // Format Header
  styleHeader(summarySheet, 'FF1E293B');
}

/** Export every observed field, including columns absent from the first row. */
export function addDatasetSheet(
  workbook: Workbook,
  rows: Array<Record<string, unknown>>,
  sheetName = 'Dataset',
  headerColor = 'FF0F766E'
): void {
  // --- Sheet: Dataset ---
  const dataSheet = workbook.addWorksheet(sheetName, {
    views: [{ showGridLines: true }],
  });

  if (rows.length > 0) {
    const columns = getRecordColumns(rows).map((col) => ({
      header: col.charAt(0).toUpperCase() + col.slice(1).replace(/_/g, ' '),
      key: col,
      width: Math.max(col.length + 5, 15),
    }));
    dataSheet.columns = columns;

    for (const row of rows) {
      dataSheet.addRow(row);
    }

    styleHeader(dataSheet, headerColor);
  }
}

/** Add record counts and comparison metadata without owning file output. */
export function addComparisonSummarySheet(
  workbook: Workbook,
  datasetName: string,
  keyField: string,
  beforeRunId: string,
  afterRunId: string,
  counts: { added: number; removed: number; updated: number }
): void {
  const summarySheet = workbook.addWorksheet('Summary & Insights', {
    views: [{ showGridLines: true }],
  });

  summarySheet.columns = [
    { header: 'Metric', key: 'metric', width: 25 },
    { header: 'Value', key: 'value', width: 50 },
  ];

  summarySheet.addRow({ metric: 'Dataset Name', value: datasetName });
  summarySheet.addRow({ metric: 'Unique Identity Field', value: keyField });
  summarySheet.addRow({ metric: 'Before Run ID', value: beforeRunId });
  summarySheet.addRow({ metric: 'After Run ID', value: afterRunId });
  summarySheet.addRow({ metric: 'Exported Date', value: new Date().toISOString() });
  summarySheet.addRow({ metric: '', value: '' });
  summarySheet.addRow({ metric: 'New Items Added', value: counts.added });
  summarySheet.addRow({ metric: 'Items Removed', value: counts.removed });
  summarySheet.addRow({ metric: 'Items Modified', value: counts.updated });

  styleHeader(summarySheet, 'FF1E293B');
}

/** Add field-level changes for modified records between two runs. */
export function addDetailedChangesSheet(workbook: Workbook, changes: ChangedRecord[]): void {
  if (changes.length === 0) return;
  const diffSheet = workbook.addWorksheet('Changes & Diffs', {
    views: [{ showGridLines: true }],
  });

  diffSheet.columns = [
    { header: 'Item Key', key: 'key', width: 25 },
    { header: 'Field Changed', key: 'field', width: 20 },
    { header: 'Previous Value', key: 'from', width: 25 },
    { header: 'New Value', key: 'to', width: 25 },
  ];

  for (const mod of changes) {
    for (const field of mod.changedFields) {
      diffSheet.addRow({
        key: mod.key,
        field,
        from: mod.before[field] !== undefined ? String(mod.before[field]) : '(missing)',
        to: mod.after[field] !== undefined ? String(mod.after[field]) : '(missing)',
      });
    }
  }

  styleHeader(diffSheet, 'FFB45309');
}

/** Add field-level changes only when there are modified records to report. */
export function addChangesSheet(workbook: Workbook, diff?: DatasetDiffResult): void {
  // --- Sheet 3: Changes & Diffs (if diff available) ---
  if (diff && diff.modified.length > 0) {
    const diffSheet = workbook.addWorksheet('Changes & Diffs');
    diffSheet.columns = [
      { header: 'Item Key', key: 'key', width: 25 },
      { header: 'Field Changed', key: 'field', width: 20 },
      { header: 'Previous Value', key: 'from', width: 25 },
      { header: 'New Value', key: 'to', width: 25 },
    ];

    for (const mod of diff.modified) {
      for (const [field, delta] of Object.entries(mod.changes)) {
        diffSheet.addRow({
          key: mod.key,
          field,
          from: String(delta.from),
          to: String(delta.to),
        });
      }
    }

    styleHeader(diffSheet, 'FFB45309');
  }
}
