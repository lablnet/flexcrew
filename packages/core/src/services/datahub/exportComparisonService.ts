import * as fs from 'node:fs';
import * as path from 'node:path';
import type { DatasetStore } from './datasetStore.js';
import { openDataHubDatabase } from './database.js';
import {
  RunComparisonSchema,
  comparisonId,
  sourceRevisions,
  readAllComparisonChanges,
} from './comparison/cache.js';
import { computeComparison } from './comparison/compute.js';
import {
  addComparisonSummarySheet,
  addDatasetSheet,
  addDetailedChangesSheet,
} from './excelWorkbook.js';
import { escapeDelimitedValue } from './exportService.js';
import { getRecordColumns } from './recordColumns.js';
import type {
  ExportComparisonOptions,
  ComparisonKind,
  ChangedRecord,
} from '../../types/datahubComparison.js';

export interface ComparisonExportData {
  datasetName: string;
  keyField: string;
  beforeRunId: string;
  afterRunId: string;
  counts: Record<ComparisonKind, number>;
  added: Array<Record<string, unknown>>;
  removed: Array<Record<string, unknown>>;
  updated: ChangedRecord[];
}

/**
 * Comparison Export Service for DataHub run differences.
 *
 * Generates multi-sheet Excel (.xlsx), CSV, TSV, or JSON containing only run differences.
 */
export class DataHubComparisonExportService {
  /**
   * Export comparison changes to a multi-sheet Excel workbook.
   */
  static async exportToXlsx(
    outputPath: string,
    data: ComparisonExportData,
    filterKind?: ComparisonKind | 'all'
  ): Promise<string> {
    // The self-contained build avoids ExcelJS's CommonJS dependency on ESM-only uuid.
    // @ts-expect-error ExcelJS only declares its root entry point.
    const ExcelJS = (await import('exceljs/dist/exceljs.js')).default;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'FlexCrew DataHub';
    workbook.created = new Date();

    addComparisonSummarySheet(
      workbook,
      data.datasetName,
      data.keyField,
      data.beforeRunId,
      data.afterRunId,
      data.counts
    );

    const exportAll = !filterKind || filterKind === 'all';
    if ((exportAll || filterKind === 'added') && data.added.length > 0) {
      addDatasetSheet(workbook, data.added, 'Added Records', 'FF0F766E');
    }
    if ((exportAll || filterKind === 'removed') && data.removed.length > 0) {
      addDatasetSheet(workbook, data.removed, 'Removed Records', 'FFE11D48');
    }
    if ((exportAll || filterKind === 'updated') && data.updated.length > 0) {
      addDetailedChangesSheet(workbook, data.updated);
    }

    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, Buffer.from(await workbook.xlsx.writeBuffer()));
    return outputPath;
  }

  /**
   * Export comparison rows to CSV or TSV.
   */
  static exportToDelimited(
    outputPath: string,
    data: ComparisonExportData,
    filterKind?: ComparisonKind | 'all',
    delimiter: ',' | '\t' = ','
  ): string {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    let rows: Array<Record<string, unknown>> = [];
    if (filterKind === 'added') {
      rows = data.added;
    } else if (filterKind === 'removed') {
      rows = data.removed;
    } else if (filterKind === 'updated') {
      rows = data.updated.flatMap((item) =>
        item.changedFields.map((field) => ({
          [data.keyField]: item.key,
          field_changed: field,
          previous_value: item.before[field] !== undefined ? item.before[field] : '',
          new_value: item.after[field] !== undefined ? item.after[field] : '',
        }))
      );
    } else {
      // Export all differences with change_type
      for (const item of data.updated) {
        for (const field of item.changedFields) {
          rows.push({
            change_type: 'updated',
            key: item.key,
            field,
            previous_value: item.before[field] !== undefined ? item.before[field] : '',
            new_value: item.after[field] !== undefined ? item.after[field] : '',
          });
        }
      }
      for (const item of data.added) {
        rows.push({
          change_type: 'added',
          key: item[data.keyField] !== undefined ? item[data.keyField] : '',
          field: '(entire record)',
          previous_value: '',
          new_value: JSON.stringify(item),
        });
      }
      for (const item of data.removed) {
        rows.push({
          change_type: 'removed',
          key: item[data.keyField] !== undefined ? item[data.keyField] : '',
          field: '(entire record)',
          previous_value: JSON.stringify(item),
          new_value: '',
        });
      }
    }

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

    fs.writeFileSync(outputPath, lines.join('\n'), 'utf-8');
    return outputPath;
  }

  /**
   * Export comparison changes to JSON.
   */
  static exportToJson(
    outputPath: string,
    data: ComparisonExportData,
    filterKind?: ComparisonKind | 'all'
  ): string {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });

    let payload: unknown;
    if (filterKind === 'added') {
      payload = data.added;
    } else if (filterKind === 'removed') {
      payload = data.removed;
    } else if (filterKind === 'updated') {
      payload = data.updated;
    } else {
      payload = {
        dataset: data.datasetName,
        keyField: data.keyField,
        beforeRunId: data.beforeRunId,
        afterRunId: data.afterRunId,
        counts: data.counts,
        added: data.added,
        removed: data.removed,
        updated: data.updated,
      };
    }

    fs.writeFileSync(outputPath, JSON.stringify(payload, null, 2), 'utf-8');
    return outputPath;
  }
}

/**
 * Export changes between two runs directly to file.
 */
export async function exportComparisonToFile(
  options: ExportComparisonOptions,
  providedStore?: DatasetStore
): Promise<string> {
  const store = providedStore ?? (await import('./datasetStore.js')).getDatasetStore();
  const dataset = store.getDataset(options.datasetId);
  if (!dataset) {
    throw new Error(`Dataset with id ${options.datasetId} not found.`);
  }

  const db = openDataHubDatabase(store.databasePath);
  try {
    const settings = RunComparisonSchema.parse({
      datasetId: options.datasetId,
      beforeRunId: options.beforeRunId,
      afterRunId: options.afterRunId,
      keyField: options.keyField,
      kind: options.kind && options.kind !== 'all' ? options.kind : 'updated',
      offset: 0,
    });

    const id = comparisonId(settings);
    const cached = db.transaction(() => {
      sourceRevisions(db, settings);
      return db.prepare('SELECT 1 FROM datahub_comparisons WHERE id=?').get(id);
    })();

    if (!cached) {
      computeComparison(
        db,
        settings,
        () => {},
        () => {}
      );
    }

    const changes = readAllComparisonChanges(
      db,
      id,
      options.kind && options.kind !== 'all' ? options.kind : undefined
    );

    if (!changes.metadata) {
      throw new Error('Comparison could not be loaded.');
    }

    const exportData: ComparisonExportData = {
      datasetName: dataset.name,
      keyField: options.keyField,
      beforeRunId: options.beforeRunId,
      afterRunId: options.afterRunId,
      counts: changes.metadata.counts,
      added: changes.added,
      removed: changes.removed,
      updated: changes.updated,
    };

    const outputDir = options.outputDir || process.cwd();
    const kindSuffix = options.kind && options.kind !== 'all' ? `_${options.kind}` : '';
    const safeName = dataset.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const filename = `${safeName}_diff_${options.beforeRunId.slice(-6)}_vs_${options.afterRunId.slice(-6)}${kindSuffix}.${options.format}`;
    const outputPath = path.join(outputDir, filename);

    if (options.format === 'xlsx') {
      return await DataHubComparisonExportService.exportToXlsx(outputPath, exportData, options.kind);
    }
    if (options.format === 'tsv') {
      return DataHubComparisonExportService.exportToDelimited(
        outputPath,
        exportData,
        options.kind,
        '\t'
      );
    }
    if (options.format === 'json') {
      return DataHubComparisonExportService.exportToJson(outputPath, exportData, options.kind);
    }

    // Default CSV
    return DataHubComparisonExportService.exportToDelimited(
      outputPath,
      exportData,
      options.kind,
      ','
    );
  } finally {
    db.close();
  }
}

