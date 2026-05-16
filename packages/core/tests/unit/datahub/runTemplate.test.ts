import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as storage from '../../../src/services/datahub/datasetStore.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import { runSavedTemplate } from '../../../src/tools/datahub/runTemplate.js';

const template = {
  id: 'template-1',
  name: 'Companies',
  sourceUrl: 'https://example.com',
  templates: [
    {
      tab: 'main',
      initSteps: [],
      perPageSteps: [{ id: 'names', action: 'data' as const, object: '.company', key: 'name' }],
    },
  ],
  schema: {},
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};
afterEach(() => vi.restoreAllMocks());

describe('Saved template runs', () => {
  it('reuses one dataset, keeps run history, and returns only latest rows by default', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-runs-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    try {
      store.saveTemplate(template);
      vi.spyOn(StepWrightRunner, 'runTemplates')
        .mockResolvedValueOnce([{ name: 'Alpha' }])
        .mockResolvedValueOnce([{ name: 'Beta' }, { name: 'Gamma' }]);
      const first = await runSavedTemplate(template.id);
      const second = await runSavedTemplate(template.id);
      expect(second.datasetId).toBe(first.datasetId);
      expect(store.listDatasets()).toHaveLength(1);
      expect(store.listTemplates()).toHaveLength(1);
      expect(store.getRuns(first.datasetId)).toHaveLength(2);
      expect(store.getItems(first.datasetId).map((item) => item.data.name)).toEqual([
        'Beta',
        'Gamma',
      ]);
      expect(store.getItems(first.datasetId, first.runId).map((item) => item.data.name)).toEqual([
        'Alpha',
      ]);
      expect(store.getDatasetView(first.datasetId).total).toBe(2);
      expect(store.getDataset(first.datasetId)?.schema).toEqual({ name: 'string' });
      expect(store.getDatasetView(first.datasetId, first.runId).rows).toEqual([{ name: 'Alpha' }]);
      expect(() => store.getDatasetView(first.datasetId, 'wrong-run')).toThrow('does not belong');
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('persists running and failed status without replacing the last successful data', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-failed-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    try {
      store.saveTemplate(template);
      const runner = vi
        .spyOn(StepWrightRunner, 'runTemplates')
        .mockResolvedValueOnce([{ name: 'Alpha' }]);
      const first = await runSavedTemplate(template.id);
      runner.mockImplementationOnce(async () => {
        expect(store.getRuns(first.datasetId)[0].status).toBe('running');
        throw new Error('Selector is missing');
      });
      await expect(runSavedTemplate(template.id)).rejects.toThrow('Selector is missing');
      expect(store.getRuns(first.datasetId)[0]).toMatchObject({
        status: 'failed',
        error: 'Selector is missing',
      });
      expect(store.listDatasets()).toHaveLength(1);
      expect(store.getItems(first.datasetId)[0].data.name).toBe('Alpha');
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('deletes templates while preserving data, then deletes dataset records and history', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-delete-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    try {
      store.saveTemplate(template);
      vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Alpha' }]);
      const result = await runSavedTemplate(template.id);
      store.deleteTemplate(template.id);
      expect(store.listTemplates()).toEqual([]);
      expect(store.getDataset(result.datasetId)?.templateId).toBeNull();
      expect(store.getItems(result.datasetId)).toHaveLength(1);
      expect(store.getRuns(result.datasetId)[0].templateId).toBeNull();
      store.deleteDataset(result.datasetId);
      expect(store.listDatasets()).toEqual([]);
      expect(store.getRuns(result.datasetId)).toEqual([]);
      expect(store.getItems(result.datasetId, result.runId)).toEqual([]);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('rejects deletion during a running extraction', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-delete-running-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    try {
      store.saveTemplate(template);
      vi.spyOn(StepWrightRunner, 'runTemplates').mockImplementation(async () => {
        const dataset = store.listDatasets()[0];
        expect(() => store.deleteTemplate(template.id)).toThrow('finish');
        expect(() => store.deleteDataset(dataset.id)).toThrow('finish');
        return [{ name: 'Alpha' }];
      });
      await runSavedTemplate(template.id);
      expect(store.listTemplates()).toHaveLength(1);
      expect(store.listDatasets()).toHaveLength(1);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('does not save identical templates again when step IDs or titles change', () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-dedup-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    try {
      store.saveTemplate(template);
      const duplicate = store.saveTemplate({
        ...template,
        id: 'template-2',
        name: 'Another title',
        sourceUrl: 'https://example.com/',
        templates: [
          {
            ...template.templates[0],
            perPageSteps: [{ ...template.templates[0].perPageSteps[0], id: 'different-step-id' }],
          },
        ],
      });
      expect(duplicate.id).toBe(template.id);
      expect(store.listTemplates()).toHaveLength(1);
      store.saveTemplate({
        ...template,
        id: 'template-3',
        templates: [
          {
            ...template.templates[0],
            perPageSteps: [{ ...template.templates[0].perPageSteps[0], object: '.other-company' }],
          },
        ],
      });
      expect(store.listTemplates()).toHaveLength(2);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('rejects zero rows and retains datasets linked to historical duplicate templates', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-empty-'));
    const store = new storage.DatasetStore(join(dir, 'test.sqlite'));
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
    try {
      store.saveTemplate(template);
      const alias = {
        ...template,
        id: 'old-duplicate',
        templates: [
          {
            ...template.templates[0],
            perPageSteps: [{ ...template.templates[0].perPageSteps[0], object: '.temporary' }],
          },
        ],
      };
      store.saveTemplate(alias);
      store.saveTemplate({ ...template, id: alias.id });
      store.saveDataset({
        id: 'existing',
        name: 'Existing data',
        templateId: alias.id,
        schema: {},
        createdAt: '2026-01-01',
        updatedAt: '2026-01-01',
      });
      vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValueOnce([]);
      await expect(runSavedTemplate(template.id)).rejects.toThrow('no usable records');
      expect(store.getRuns('existing')[0].status).toBe('failed');
      expect(store.listDatasets()).toHaveLength(1);
      expect(store.listTemplates()).toHaveLength(1);
      expect(store.getItems('existing')).toEqual([]);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
