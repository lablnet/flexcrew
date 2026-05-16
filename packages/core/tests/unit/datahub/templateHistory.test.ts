import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as storage from '../../../src/services/datahub/datasetStore.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import { saveVerifiedTemplate } from '../../../src/services/datahub/templateService.js';
import { resolveTemplateReview } from '../../../src/services/datahub/templateReviewService.js';
import { runSavedTemplate } from '../../../src/services/datahub/templateRunService.js';
import { TemplateHistoryStore } from '../../../src/services/datahub/templateHistory.js';
import { openDataHubDatabase } from '../../../src/services/datahub/database.js';
import { DataHubOperationError } from '../../../src/services/datahub/operationErrors.js';

const original = {
  id: 'history-template',
  name: 'Original',
  sourceUrl: 'https://example.com',
  templates: [
    {
      tab: 'main',
      initSteps: [],
      perPageSteps: [{ id: 'name', action: 'data' as const, object: '.old', key: 'name' }],
    },
  ],
  schema: { name: 'string' as const },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};
let store: storage.DatasetStore;
let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'datahub-history-'));
  store = new storage.DatasetStore(join(folder, 'test.sqlite'));
  vi.spyOn(storage, 'getDatasetStore').mockImplementation(() => store);
});
afterEach(() => {
  store.close();
  vi.restoreAllMocks();
  rmSync(folder, { recursive: true, force: true });
});
/** Validate changed selectors through the same proposal path used by the agent. */
const propose = (name: string) =>
  saveVerifiedTemplate({
    template_id: original.id,
    name,
    url: original.sourceUrl,
    templates: [
      {
        ...original.templates[0],
        perPageSteps: [{ ...original.templates[0].perPageSteps[0], object: '.fixed' }],
      },
    ],
  });

describe('Template maintenance', () => {
  it('retains immutable versions across reopen without duplicate baselines', () => {
    store.saveTemplate(original);
    store.saveTemplate({ ...original, name: 'Second', updatedAt: '2026-02-01' });
    store.close();
    store = new storage.DatasetStore(join(folder, 'test.sqlite'));
    const versions = store.templateHistory.versions(original.id);
    expect(versions.map((item) => item.version)).toEqual([2, 1]);
    expect(versions[1].template.name).toBe('Original');
    expect(versions[0].template.name).toBe('Second');
  });
  it('stages verified repairs without replacement and approves exactly once', async () => {
    store.saveTemplate(original);
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Verified company' }]);
    const result = await propose('Repaired');
    expect(result.status).toBe('pending_review');
    expect(store.getTemplate(original.id)?.name).toBe('Original');
    expect(store.templateHistory.versions(original.id)).toHaveLength(1);
    expect(result.review?.records).toEqual([{ name: 'Verified company' }]);
    resolveTemplateReview(result.review!.id, 'approve');
    expect(store.getTemplate(original.id)?.name).toBe('Repaired');
    expect(store.templateHistory.versions(original.id).map((item) => item.version)).toEqual([2, 1]);
    expect(() => resolveTemplateReview(result.review!.id, 'approve')).toThrow('no longer pending');
  });
  it('rejects stale approval and preserves the active version after rejection', async () => {
    store.saveTemplate(original);
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Verified' }]);
    const first = await propose('First repair');
    const competing = await propose('Competing repair');
    resolveTemplateReview(first.review!.id, 'approve');
    expect(() => resolveTemplateReview(competing.review!.id, 'approve')).toThrow('changed');
    resolveTemplateReview(competing.review!.id, 'reject');
    expect(store.getTemplate(original.id)?.name).toBe('First repair');
    expect(store.templateHistory.getReview(competing.review!.id)?.status).toBe('rejected');
  });
  it('rejects empty repairs and removes versions only with template deletion', async () => {
    store.saveTemplate(original);
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([]);
    await expect(propose('Invalid')).rejects.toThrow('no usable records');
    expect(store.templateHistory.reviews(original.id)).toHaveLength(0);
    store.deleteTemplate(original.id);
    expect(store.templateHistory.versions(original.id)).toHaveLength(0);
  });
  it('migrates a catalog without history and preserves the existing current definition', () => {
    store.saveTemplate(original);
    store.close();
    const legacy = openDataHubDatabase(join(folder, 'test.sqlite'));
    legacy.exec('DROP TABLE datahub_template_versions; DROP TABLE datahub_template_reviews;');
    legacy.close();
    store = new storage.DatasetStore(join(folder, 'test.sqlite'));
    expect(store.getTemplate(original.id)?.name).toBe('Original');
    expect(store.templateHistory.versions(original.id)).toHaveLength(1);
  });
  it('rolls back an approval if its review status cannot be persisted', async () => {
    store.saveTemplate(original);
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'Verified' }]);
    const proposal = await propose('Atomic repair');
    vi.spyOn(TemplateHistoryStore.prototype, 'resolve').mockImplementationOnce(() => {
      throw new Error('Disk write failed');
    });
    expect(() => resolveTemplateReview(proposal.review!.id, 'approve')).toThrow(
      'Disk write failed'
    );
    expect(store.getTemplate(original.id)?.name).toBe('Original');
    expect(store.templateHistory.versions(original.id)).toHaveLength(1);
    expect(store.templateHistory.getReview(proposal.review!.id)?.status).toBe('pending');
  });
  it('persists cancellation and timeout with version provenance, retaining successful records', async () => {
    store.saveTemplate(original);
    const runner = vi
      .spyOn(StepWrightRunner, 'runTemplates')
      .mockResolvedValueOnce([{ name: 'Keep me' }]);
    const first = await runSavedTemplate(original.id);
    for (const [code, status] of [
      ['CANCELLED', 'cancelled'],
      ['TIMEOUT', 'timed_out'],
    ] as const) {
      runner.mockRejectedValueOnce(new DataHubOperationError(code, status));
      await expect(runSavedTemplate(original.id)).rejects.toThrow(status);
      expect(store.getRuns(first.datasetId)[0]).toMatchObject({ status, templateVersion: 1 });
      expect(store.getItems(first.datasetId)[0].data).toEqual({ name: 'Keep me' });
    }
  });
});
