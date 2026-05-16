import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { QualityRulesSchema } from '../../../src/types/datahubQuality.js';
import {
  checkFieldQuality,
  assertFieldQuality,
} from '../../../src/services/datahub/quality/checks.js';
import * as storage from '../../../src/services/datahub/datasetStore.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import { runSavedTemplate } from '../../../src/services/datahub/templateRunService.js';
import { saveVerifiedTemplate } from '../../../src/services/datahub/templateService.js';
import {
  getQualitySettings,
  saveQualitySettings,
} from '../../../src/services/datahub/quality/settings.js';
import { DataHubScheduledExecution } from '../../../src/services/datahub/schedules/execution.js';
import { saveDataHubSchedule } from '../../../src/services/datahub/schedules/service.js';
import { ValidateTemplateTool } from '../../../src/tools/datahub/validateTemplate.js';
import { DiscoverAndExtractTool } from '../../../src/tools/datahub/discoverAndExtract.js';

const base = 'https://example.com/directory/';
const rules = QualityRulesSchema.parse({
  requiredFields: ['name'],
  urlFields: ['website'],
  minRows: 1,
  maxRows: 20,
});
const template = {
  id: 'quality-template',
  name: 'Companies',
  sourceUrl: base,
  templates: [
    {
      tab: 'companies',
      initSteps: [],
      perPageSteps: [
        { id: 'name', action: 'data' as const, key: 'name', object: '.name' },
        { id: 'website', action: 'data' as const, key: 'website', object: '.website' },
      ],
    },
  ],
  schema: { name: 'string' as const, website: 'string' as const },
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
};

describe('deterministic field quality checks', () => {
  it('flags every failure without changing the input rows', () => {
    const rows = [
      { name: ' ', website: 'javascript:alert(1)' },
      { name: 'Alpha', website: 'https://example.com' },
      { name: 'Alpha', website: 'https://example.com' },
    ];
    const original = structuredClone(rows);
    const report = checkFieldQuality(rows, { ...rules, maxRows: 2 }, base);
    expect(report.counts).toEqual({
      missing_required: 1,
      duplicate_row: 1,
      invalid_url: 1,
      row_count: 1,
    });
    expect(report.status).toBe('failed');
    expect(report.issues.find((issue) => issue.code === 'duplicate_row')).toMatchObject({
      row: 3,
      duplicateOf: 2,
    });
    expect(rows).toEqual(original);
    expect(() => assertFieldQuality(report)).toThrow('Quality failed');
  });
  it('accepts false and zero while rejecting null, whitespace and empty containers', () => {
    const rows = [
      { name: 0 },
      { name: false },
      { name: null },
      { name: '\n ' },
      { name: [] },
      { name: {} },
    ];
    expect(
      checkFieldQuality(rows, { ...rules, urlFields: [], detectDuplicates: false }, base).counts
        .missing_required
    ).toBe(4);
  });
  it('skips blank optional URLs but required URL fields still fail', () => {
    expect(checkFieldQuality([{ name: 'A', website: '' }], rules, base).status).toBe('passed');
    expect(
      checkFieldQuality(
        [{ name: 'A', website: '' }],
        { ...rules, requiredFields: ['website'] },
        base
      ).counts.missing_required
    ).toBe(1);
  });
  it.each([
    'javascript:alert(1)',
    'mailto:a@example.com',
    'data:text/html,test',
    'file:///tmp/test',
    'https://',
    'https://example.com/a b',
    42,
  ])('flags invalid HTTP(S) URLs: %s', (website) => {
    expect(checkFieldQuality([{ name: 'A', website }], rules, base).counts.invalid_url).toBe(1);
  });
  it('accepts full HTTP(S) URLs and explicitly allowed relative links without modifying them', () => {
    const rows = [
      { name: 'A', website: '/company/a' },
      { name: 'B', website: '../company/b' },
      { name: 'C', website: 'https://example.com/c' },
    ];
    expect(checkFieldQuality(rows, rules, base).counts.invalid_url).toBe(2);
    expect(
      checkFieldQuality(rows, { ...rules, allowRelativeUrls: true }, base).counts.invalid_url
    ).toBe(0);
    expect(rows[0].website).toBe('/company/a');
  });
  it('finds whole-row duplicates independent of nested key order and distinguishes missing fields', () => {
    const rows = [
      { id: 1, nested: { a: 1, b: 2 } },
      { nested: { b: 2, a: 1 }, id: 1 },
      { id: 1, nested: { a: 1, b: 2 }, extra: null },
    ];
    expect(
      checkFieldQuality(rows, { ...rules, requiredFields: [], urlFields: [] }, base).counts
        .duplicate_row
    ).toBe(1);
  });
  it('bounds report examples but counts all issues and preserves warning rows', () => {
    const rows = Array.from({ length: 250 }, () => ({ name: '', website: 'broken' }));
    const report = checkFieldQuality(
      rows,
      { ...rules, onFailure: 'warn', maxRows: undefined },
      base
    );
    expect(report.status).toBe('warning');
    expect(report.totalIssues).toBe(749);
    expect(report.issues).toHaveLength(100);
    expect(report.truncated).toBe(true);
    expect(rows).toHaveLength(250);
    expect(() => assertFieldQuality(report)).not.toThrow();
  });
  it('validates min/max boundaries and allows all checks to be disabled', () => {
    expect(() => QualityRulesSchema.parse({ minRows: 10, maxRows: 2 })).toThrow('Minimum');
    expect(() => QualityRulesSchema.parse({ minRows: -1 })).toThrow();
    expect(() => QualityRulesSchema.parse({ requiredFields: ['name', 'name'] })).toThrow('once');
    expect(checkFieldQuality([], { ...rules, enabled: false }, base).totalIssues).toBe(0);
    expect(
      checkFieldQuality([{ name: 'A' }], { ...rules, minRows: 1, maxRows: 1 }, base).status
    ).toBe('passed');
  });
  it('can be represented in tool JSON schemas without transforms', () => {
    expect(() => QualityRulesSchema.toJSONSchema()).not.toThrow();
  });
});

describe('quality policies in persisted workflows', () => {
  let store: storage.DatasetStore, dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'datahub-quality-'));
    store = new storage.DatasetStore(join(dir, 'db.sqlite'));
    store.saveTemplate(template);
    vi.spyOn(storage, 'getDatasetStore').mockReturnValue(store);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  /** Save policy using the same revision-protected service as trusted UI IPC. */
  const enable = (store: storage.DatasetStore, policy = rules) =>
    saveQualitySettings(
      store,
      template.id,
      policy,
      getQualitySettings(store, template.id).revision
    );
  it('persists versioned settings, protects concurrent edits and rejects undeclared fields', () => {
    const settings = getQualitySettings(store, template.id);
    expect(settings.rules.enabled).toBe(false);
    enable(store);
    expect(store.templateHistory.versions(template.id)).toHaveLength(2);
    expect(() => saveQualitySettings(store, template.id, rules, settings.revision)).toThrow(
      'changed'
    );
    expect(() => enable(store, { ...rules, requiredFields: ['unknown'] })).toThrow(
      'does not exist'
    );
    store.close();
    store = new storage.DatasetStore(join(dir, 'db.sqlite'));
    expect(store.getTemplate(template.id)?.qualityRules).toEqual(rules);
  });
  it('rejects blocking failures, retains their report and preserves successful/exportable rows', async () => {
    enable(store);
    const extract = vi
      .spyOn(StepWrightRunner, 'runTemplates')
      .mockResolvedValue([{ name: 'Alpha', website: 'https://example.com' }]);
    const first = await runSavedTemplate(template.id);
    extract.mockResolvedValue([{ name: '', website: 'bad' }]);
    await expect(runSavedTemplate(template.id)).rejects.toThrow('Quality failed');
    const failed = store.getRuns(first.datasetId)[0];
    expect(failed.status).toBe('failed');
    expect(failed.rowCount).toBe(0);
    expect(failed.qualityReport).toMatchObject({
      status: 'failed',
      rowCount: 1,
      counts: { missing_required: 1, invalid_url: 1 },
    });
    expect(store.getAllItems(first.datasetId, failed.id)).toEqual([]);
    expect(store.getItems(first.datasetId)[0].data.name).toBe('Alpha');
  });
  it('saves every warning row and preserves historical policy snapshots', async () => {
    enable(store, { ...rules, onFailure: 'warn' });
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([
      { name: '', website: 'bad' },
      { name: '', website: 'bad' },
    ]);
    const result = await runSavedTemplate(template.id);
    expect(result.status).toBe('completed');
    expect(result.qualityReport?.status).toBe('warning');
    expect(result.summary).toContain('Quality warning');
    expect(store.getItems(result.datasetId)).toHaveLength(2);
    enable(store, { ...rules, enabled: false });
    expect(store.getRuns(result.datasetId)[0].qualityReport?.rules.onFailure).toBe('warn');
  });
  it('enforces min/max count rules and never permits an empty extraction', async () => {
    enable(store, { ...rules, minRows: 2 });
    const extract = vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: 'A' }]);
    await expect(runSavedTemplate(template.id)).rejects.toThrow('at least 2');
    enable(store, { ...rules, onFailure: 'warn', minRows: 0 });
    extract.mockResolvedValue([]);
    await expect(runSavedTemplate(template.id)).rejects.toThrow('no usable records');
  });
  it('does not let repair validation bypass existing quality rules', async () => {
    enable(store);
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: '' }]);
    await expect(
      saveVerifiedTemplate({
        template_id: template.id,
        name: template.name,
        url: base,
        templates: template.templates,
        quality_rules: { ...rules, enabled: false },
      })
    ).rejects.toThrow('Quality failed');
    expect(store.templateHistory.reviews(template.id)).toHaveLength(0);
    const output = JSON.parse(
      await new ValidateTemplateTool()._call({
        template_id: template.id,
        templates: template.templates,
        quality_rules: { ...rules, enabled: false },
      })
    );
    expect(output.valid).toBe(false);
    expect(output.qualityReport.status).toBe('failed');
  });
  it('applies requested checks to standalone discovery before saving any data', async () => {
    vi.spyOn(StepWrightRunner, 'runTemplates').mockResolvedValue([{ name: '', website: 'bad' }]);
    await expect(
      new DiscoverAndExtractTool()._call({
        url: base,
        instruction: 'companies',
        templates: template.templates,
        is_recurring: false,
        quality_rules: rules,
      })
    ).rejects.toThrow('Quality failed');
    expect(store.listDatasets()).toEqual([]);
  });
  it('preserves the scheduled baseline on strict failures and deduplicates warning alerts until recovery', async () => {
    enable(store);
    const extract = vi
      .spyOn(StepWrightRunner, 'runTemplates')
      .mockResolvedValue([{ name: 'A', website: 'https://example.com' }]);
    const alerts = vi.fn();
    const engine = new DataHubScheduledExecution(store, {
      run: (s) => runSavedTemplate(s.templateId, s.datasetId),
      changed: () => {},
      alert: alerts,
    });
    const schedule = saveDataHubSchedule(store, 'chat', {
      templateId: template.id,
      frequency: 'daily',
      time: '09:00',
      timezone: 'UTC',
      keyField: 'name',
      enabled: false,
    });
    await engine.execute(schedule.id, new AbortController().signal);
    const baseline = store.schedules.get(schedule.id)!.baselineRunId;
    extract.mockResolvedValue([{ name: 'A', website: 'bad' }]);
    expect((await engine.execute(schedule.id, new AbortController().signal))?.status).toBe('error');
    expect(store.schedules.get(schedule.id)?.baselineRunId).toBe(baseline);
    enable(store, { ...rules, onFailure: 'warn' });
    await engine.execute(schedule.id, new AbortController().signal);
    expect(store.schedules.alerts().filter((a) => a.kind === 'quality')).toHaveLength(1);
    await engine.execute(schedule.id, new AbortController().signal);
    expect(store.schedules.alerts().filter((a) => a.kind === 'quality')).toHaveLength(1);
    extract.mockResolvedValue([{ name: 'A', website: 'https://example.com' }]);
    await engine.execute(schedule.id, new AbortController().signal);
    extract.mockResolvedValue([{ name: 'A', website: 'bad' }]);
    await engine.execute(schedule.id, new AbortController().signal);
    expect(store.schedules.alerts().filter((a) => a.kind === 'quality')).toHaveLength(2);
  });
});
