import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatasetStore } from '../../../src/services/datahub/datasetStore.js';
import {
  exportComparisonToFile,
  DataHubComparisonExportService,
} from '../../../src/services/datahub/exportComparisonService.js';

describe('DataHub comparison export service', () => {
  let store: DatasetStore;
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'comparison-export-test-'));
    store = new DatasetStore(join(dir, 'test.sqlite'));
    store.saveDataset({
      id: 'ds-export',
      name: 'Products',
      schema: { sku: 'string', price: 'number' },
      createdAt: '',
      updatedAt: '',
    });
  });

  afterEach(() => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });

  function populateRuns() {
    // Before run: sku 1 ($10), sku 2 ($20)
    store.saveRun({
      id: 'run-1',
      datasetId: 'ds-export',
      status: 'completed',
      rowCount: 2,
      createdAt: '',
    });
    store.saveItems([
      { id: 'item-1-1', datasetId: 'ds-export', runId: 'run-1', data: { sku: 'SKU1', price: 10, title: 'Widget' }, createdAt: '' },
      { id: 'item-1-2', datasetId: 'ds-export', runId: 'run-1', data: { sku: 'SKU2', price: 20, title: 'Gadget' }, createdAt: '' },
    ]);

    // After run: sku 1 ($15 - changed), sku 3 ($30 - added), sku 2 removed
    store.saveRun({
      id: 'run-2',
      datasetId: 'ds-export',
      status: 'completed',
      rowCount: 2,
      createdAt: '',
    });
    store.saveItems([
      { id: 'item-2-1', datasetId: 'ds-export', runId: 'run-2', data: { sku: 'SKU1', price: 15, title: 'Widget' }, createdAt: '' },
      { id: 'item-2-3', datasetId: 'ds-export', runId: 'run-2', data: { sku: 'SKU3', price: 30, title: 'Tool' }, createdAt: '' },
    ]);
  }

  it('exports all comparison changes to Excel (.xlsx)', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'xlsx',
        outputDir: dir,
      },
      store
    );

    expect(outPath).toContain('products_diff_');
    expect(outPath.endsWith('.xlsx')).toBe(true);

    // Verify workbook contents
    // @ts-expect-error ExcelJS entry
    const ExcelJS = (await import('exceljs/dist/exceljs.js')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(outPath));

    const summarySheet = wb.getWorksheet('Summary & Insights');
    expect(summarySheet).toBeDefined();

    const addedSheet = wb.getWorksheet('Added Records');
    expect(addedSheet).toBeDefined();

    const removedSheet = wb.getWorksheet('Removed Records');
    expect(removedSheet).toBeDefined();

    const changedSheet = wb.getWorksheet('Changes & Diffs');
    expect(changedSheet).toBeDefined();
  });

  it('exports updated changes only to CSV with field diffs', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'csv',
        kind: 'updated',
        outputDir: dir,
      },
      store
    );

    const content = readFileSync(outPath, 'utf8');
    expect(content).toContain('sku,field_changed,previous_value,new_value');
    expect(content).toContain('SKU1,price,10,15');
  });

  it('exports added changes only to CSV', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'csv',
        kind: 'added',
        outputDir: dir,
      },
      store
    );

    const content = readFileSync(outPath, 'utf8');
    expect(content).toContain('sku,price,title');
    expect(content).toContain('SKU3,30,Tool');
  });

  it('exports removed changes only to CSV', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'csv',
        kind: 'removed',
        outputDir: dir,
      },
      store
    );

    const content = readFileSync(outPath, 'utf8');
    expect(content).toContain('sku,price,title');
    expect(content).toContain('SKU2,20,Gadget');
  });

  it('exports all changes to CSV with change_type classification', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'csv',
        kind: 'all',
        outputDir: dir,
      },
      store
    );

    const content = readFileSync(outPath, 'utf8');
    expect(content).toContain('change_type,key,field,previous_value,new_value');
    expect(content).toContain('updated,SKU1,price,10,15');
    expect(content).toContain('added,SKU3,(entire record),');
    expect(content).toContain('removed,SKU2,(entire record),');
  });

  it('exports comparison to JSON with full structured data', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'json',
        kind: 'all',
        outputDir: dir,
      },
      store
    );

    const json = JSON.parse(readFileSync(outPath, 'utf8'));
    expect(json.dataset).toBe('Products');
    expect(json.keyField).toBe('sku');
    expect(json.counts).toEqual({ added: 1, removed: 1, updated: 1 });
    expect(json.added).toHaveLength(1);
    expect(json.removed).toHaveLength(1);
    expect(json.updated).toHaveLength(1);
  });

  it('exports category-filtered JSON', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'json',
        kind: 'added',
        outputDir: dir,
      },
      store
    );

    const json = JSON.parse(readFileSync(outPath, 'utf8'));
    expect(Array.isArray(json)).toBe(true);
    expect(json).toHaveLength(1);
    expect(json[0].sku).toBe('SKU3');
  });

  it('exports comparison to TSV', async () => {
    populateRuns();
    const outPath = await exportComparisonToFile(
      {
        datasetId: 'ds-export',
        beforeRunId: 'run-1',
        afterRunId: 'run-2',
        keyField: 'sku',
        format: 'tsv',
        kind: 'updated',
        outputDir: dir,
      },
      store
    );

    const content = readFileSync(outPath, 'utf8');
    expect(content).toContain('sku\tfield_changed\tprevious_value\tnew_value');
    expect(content).toContain('SKU1\tprice\t10\t15');
  });

  it('rejects comparison export for non-existent dataset', async () => {
    await expect(
      exportComparisonToFile(
        {
          datasetId: 'unknown',
          beforeRunId: 'run-1',
          afterRunId: 'run-2',
          keyField: 'sku',
          format: 'json',
          outputDir: dir,
        },
        store
      )
    ).rejects.toThrow('Dataset with id unknown not found.');
  });
});
