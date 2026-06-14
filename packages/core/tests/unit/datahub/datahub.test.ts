import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  pruneHtmlToSkeleton,
  htmlToCleanMarkdown,
} from '../../../src/services/datahub/domPruner.js';
import { DataHubPostProcessor } from '../../../src/services/datahub/postProcessor.js';
import { DatasetDiffEngine } from '../../../src/services/datahub/diffEngine.js';
import { DatasetStore } from '../../../src/services/datahub/datasetStore.js';
import { DataHubExportService } from '../../../src/services/datahub/exportService.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import * as database from '../../../src/services/datahub/database.js';
import { TabTemplate } from '../../../src/types/datahub.js';

describe('DataHub & StepWright Core Pipeline', () => {
  describe('DOM Pruner', () => {
    it('strips scripts, styles, iframes, and svgs', () => {
      const dirtyHtml = `
        <html>
          <head><style>.ad { color: red; }</style><script>console.log("ad")</script></head>
          <body>
            <header><nav><a href="/home">Home</a></nav></header>
            <main>
              <article class="company-card">
                <h3>Acme Corp</h3>
                <p>Leading tech company</p>
                <svg><path d="M0 0h24v24H0z"/></svg>
              </article>
            </main>
            <footer>Copyright 2026</footer>
          </body>
        </html>
      `;

      const skeleton = pruneHtmlToSkeleton(dirtyHtml);
      expect(skeleton).not.toContain('<script>');
      expect(skeleton).not.toContain('<style>');
      expect(skeleton).not.toContain('<svg>');
      expect(skeleton).not.toContain('<footer>');
      expect(skeleton).toContain('Acme Corp');
    });

    it('collapses repetitive siblings to reduce tokens', () => {
      let repeated = '<ul>';
      for (let i = 0; i < 20; i++) {
        repeated += `<li class="item">Item #${i}</li>`;
      }
      repeated += '</ul>';

      const skeleton = pruneHtmlToSkeleton(repeated, { maxSampleSiblings: 2 });
      expect(skeleton).toContain('Item #0');
      expect(skeleton).toContain('Item #1');
      expect(skeleton).toContain('collapsed for brevity');
    });

    it('converts clean HTML to Markdown for one-time lookups', () => {
      const html =
        '<h1>Company Directory</h1><p>Welcome!</p><a href="https://example.com">Visit site</a>';
      const md = htmlToCleanMarkdown(html);
      expect(md).toContain('# Company Directory');
      expect(md).toContain('[Visit site](https://example.com)');
    });
  });

  describe('PostProcessor', () => {
    it('normalizes currencies and numbers', () => {
      expect(DataHubPostProcessor.cleanNumber('$1,299.95')).toBe(1299.95);
      expect(DataHubPostProcessor.cleanNumber('EUR 45.00')).toBe(45);
      expect(DataHubPostProcessor.cleanNumber(100)).toBe(100);
      expect(DataHubPostProcessor.cleanNumber('invalid')).toBeNull();
    });

    it('normalizes dates and text', () => {
      expect(DataHubPostProcessor.cleanDate('October 19, 2026')).toBe('2026-10-19');
      expect(DataHubPostProcessor.cleanText('  Multi   line \n text ')).toBe('Multi line text');
    });

    it('normalizes full record schemas', () => {
      const raw = {
        name: '  Widget Pro ',
        price: ' $89.99 ',
        in_stock: 'true',
        release_date: '2026-05-10',
      };
      const schema = {
        name: 'string' as const,
        price: 'number' as const,
        in_stock: 'boolean' as const,
        release_date: 'date' as const,
      };
      const cleaned = DataHubPostProcessor.normalizeRecord(raw, schema);
      expect(cleaned.name).toBe('Widget Pro');
      expect(cleaned.price).toBe(89.99);
      expect(cleaned.in_stock).toBe(true);
      expect(cleaned.release_date).toBe('2026-05-10');
    });
  });

  describe('DatasetDiffEngine', () => {
    it('detects added, removed, and modified records between runs', () => {
      const runA = [
        {
          id: '1',
          datasetId: 'ds1',
          runId: 'run1',
          data: { id: 'p1', name: 'Widget A', price: 100 },
          createdAt: '',
        },
        {
          id: '2',
          datasetId: 'ds1',
          runId: 'run1',
          data: { id: 'p2', name: 'Widget B', price: 50 },
          createdAt: '',
        },
      ];
      const runB = [
        {
          id: '3',
          datasetId: 'ds1',
          runId: 'run2',
          data: { id: 'p1', name: 'Widget A', price: 80 },
          createdAt: '',
        }, // price modified
        {
          id: '4',
          datasetId: 'ds1',
          runId: 'run2',
          data: { id: 'p3', name: 'Widget C', price: 120 },
          createdAt: '',
        }, // added (p2 removed)
      ];

      const diff = DatasetDiffEngine.compareRuns('ds1', 'run1', runA, 'run2', runB, 'id');
      expect(diff.addedCount).toBe(1);
      expect(diff.removedCount).toBe(1);
      expect(diff.modifiedCount).toBe(1);
      expect(diff.modified[0].changes.price).toEqual({ from: 100, to: 80 });
      expect(diff.summary.some((s) => s.includes('price changed from 100 to 80'))).toBe(true);
    });
  });

  describe('DatasetStore & StepWrightRunner', () => {
    let tempDir: string;
    let store: DatasetStore;

    beforeEach(() => {
      tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'datahub-test-'));
      store = new DatasetStore(path.join(tempDir, 'test.sqlite'));
    });

    afterEach(() => {
      store.close();
      fs.rmSync(tempDir, { recursive: true, force: true });
    });

    it('persists and retrieves templates, datasets, runs, and items', () => {
      const template: any = {
        id: 'tpl-1',
        name: 'Test Template',
        sourceUrl: 'https://example.com',
        templates: [],
        schema: { title: 'string' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      store.saveTemplate(template);
      const retrieved = store.getTemplate('tpl-1');
      expect(retrieved?.name).toBe('Test Template');
      store.close();
      store = new DatasetStore(path.join(tempDir, 'test.sqlite'));
      expect(store.getTemplate('tpl-1')).toMatchObject(template);
      expect(store.listTemplates()).toHaveLength(1);

      store.saveDataset({
        id: 'ds-1',
        name: 'Products Dataset',
        schema: { title: 'string' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      expect(store.getDataset('ds-1')?.name).toBe('Products Dataset');

      store.saveItems([
        { id: 'i1', datasetId: 'ds-1', runId: 'r1', data: { title: 'Widget 1' }, createdAt: '' },
        { id: 'i2', datasetId: 'ds-1', runId: 'r1', data: { title: 'Widget 2' }, createdAt: '' },
      ]);
      const items = store.getItems('ds-1');
      expect(items.length).toBe(2);
      expect(items[0].data.title).toBe('Widget 1');
    });

    it('rolls back partial catalog writes', () => {
      expect(() =>
        store.transaction(() => {
          store.saveDataset({
            id: 'rollback',
            name: 'Partial',
            schema: {},
            createdAt: '',
            updatedAt: '',
          });
          throw new Error('item write failed');
        })
      ).toThrow('item write failed');
      expect(store.getDataset('rollback')).toBeNull();
    });

    it('fails visibly when SQLite initialization fails', () => {
      const spy = vi.spyOn(database, 'openDataHubDatabase').mockImplementation(() => {
        throw new Error('disk unavailable');
      });
      try {
        expect(() => new DatasetStore(path.join(tempDir, 'broken.sqlite'))).toThrow(
          'DataHub storage could not open'
        );
      } finally {
        spy.mockRestore();
      }
    });

    it('rejects reads and writes after close instead of claiming success', () => {
      store.close();
      expect(() => store.listTemplates()).toThrow('storage is closed');
      expect(() => store.saveItems([])).toThrow('storage is closed');
    });

    it('reports a missing runtime instead of inventing sample records', async () => {
      const { chromium } = await import('playwright-core');
      const launchSpy = vi
        .spyOn(chromium, 'launch')
        .mockRejectedValue(new Error('Browser binary missing'));
      try {
        await expect(StepWrightRunner.runTemplates([])).rejects.toThrow(
          'StepWright runtime is unavailable'
        );
      } finally {
        launchSpy.mockRestore();
      }
    });
  });

  describe('DataHubExportService', () => {
    it('exports datasets to valid CSV and JSON', async () => {
      const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'datahub-export-test-'));
      const rows = [
        { name: 'Alpha', price: 99.5 },
        { name: 'Beta, with comma', price: 149.0 },
      ];

      const csvPath = path.join(tempDir, 'test.csv');
      await DataHubExportService.exportDataset('csv', csvPath, 'Test Dataset', rows);
      const csvContent = fs.readFileSync(csvPath, 'utf-8');
      expect(csvContent).toContain('name,price');
      expect(csvContent).toContain('"Beta, with comma"');

      const jsonPath = path.join(tempDir, 'test.json');
      await DataHubExportService.exportDataset('json', jsonPath, 'Test Dataset', rows);
      const jsonContent = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
      expect(jsonContent.length).toBe(2);
      expect(jsonContent[0].name).toBe('Alpha');
      const xlsxPath = path.join(tempDir, 'test.xlsx');
      await DataHubExportService.exportDataset('xlsx', xlsxPath, 'Test Dataset', rows);
      // @ts-expect-error bundled ExcelJS entry has no declaration file
      const ExcelJS = (await import('exceljs/dist/exceljs.js')).default;
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(fs.readFileSync(xlsxPath));
      expect(workbook.getWorksheet('Dataset')?.getRow(2).getCell(1).value).toBe('Alpha');
      fs.rmSync(tempDir, { recursive: true, force: true });
    });
  });
});
