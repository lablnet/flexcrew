import { checkFieldQuality, assertFieldQuality } from './quality/checks.js';
import { applyFieldTransforms } from './transforms/transforms.js';
import type { QualityRules } from '../../types/datahubQuality.js';
import type { TemplateTransforms } from '../../types/datahubTransforms.js';
import { templateRevision } from './templateHistory.js';
import { randomUUID } from 'node:crypto';
import type { TabTemplate } from '../../types/datahub.js';
import { getStorageProvider } from '../storage/factory.js';
import type { DatasetStore } from './datasetStore.js';
import { StepWrightRunner } from './stepwrightRunner.js';
import { inferDatasetSchema } from './schema.js';
import { assertExtractionRows } from './templateValidation.js';
import { withSourceNavigation } from './templatePreparation.js';

export interface SaveVerifiedTemplateInput {
  template_id?: string;
  quality_rules?: QualityRules;
  transforms?: TemplateTransforms;
  name: string;
  url: string;
  description?: string;
  templates: TabTemplate[];
}

/**
 * Execute a template and persist it only when real, usable records are returned.
 * Repairs are verified proposals; only explicit UI approval replaces an existing definition.
 * @param input Template metadata and the exact steps to validate and save.
 * @returns The active template, verification preview, and a pending review for an existing definition.
 */
export async function saveVerifiedTemplate(
  input: SaveVerifiedTemplateInput,
  providedStore?: DatasetStore
) {
  const store = providedStore ?? getStorageProvider().datahub.getRawStore!();
  const existing = input.template_id ? store.getTemplate(input.template_id) : null;
  if (input.template_id && !existing) throw new Error('Template to update was not found.');
  const templates = withSourceNavigation(input.templates, input.url);
  let rows = await StepWrightRunner.runTemplates(templates);
  const transforms = existing ? existing.transforms : input.transforms;
  if (transforms?.enabled) {
    rows = applyFieldTransforms(rows, transforms);
  }
  const qualityRules = existing ? existing.qualityRules : input.quality_rules;
  const qualityReport = qualityRules?.enabled
    ? checkFieldQuality(rows, qualityRules, input.url)
    : undefined;
  assertFieldQuality(qualityReport);
  assertExtractionRows(rows);
  const now = new Date().toISOString();
  const template = {
    id: existing?.id ?? `tpl-${randomUUID()}`,
    name: input.name,
    sourceUrl: input.url,
    description: input.description,
    templates,
    ...(qualityRules ? { qualityRules } : {}),
    ...(transforms ? { transforms } : {}),
    schema: inferDatasetSchema(rows, templates),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
  if (existing && templateRevision(existing) !== templateRevision(template)) {
    // Re-read after browser execution: a concurrent approval must not silently change our baseline.
    const review = store.transaction(() => {
      const current = store.getTemplate(existing.id);
      if (!current || templateRevision(current) !== templateRevision(existing))
        throw new Error(
          'Template changed during validation. Read it again before proposing this repair.'
        );
      return store.templateHistory.propose(existing, template, rows);
    });
    return {
      status: 'pending_review' as const,
      verified: true,
      qualityReport,
      rowCount: rows.length,
      records: rows.slice(0, 20),
      template: existing,
      review,
    };
  }
  const saved = store.saveTemplate(template);
  return {
    status: saved.id === template.id ? 'saved' : 'existing',
    verified: true,
    qualityReport,
    rowCount: rows.length,
    records: rows.slice(0, 20),
    template: saved,
  };
}
