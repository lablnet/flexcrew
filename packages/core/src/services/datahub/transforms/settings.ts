import {
  TemplateTransformsSchema,
  type TemplateTransforms,
} from '../../../types/datahubTransforms.js';
import type { DatasetStore } from '../datasetStore.js';
import { templateRevision } from '../templateHistory.js';
import { templateScheduleFields } from '../schedules/service.js';

/**
 * Return the versioned field transform settings alongside the template revision for optimistic UI updates.
 */
export function getTransformSettings(store: DatasetStore, id: string) {
  const template = store.getTemplate(id);
  if (!template) throw new Error('Saved template not found.');
  return {
    transforms:
      template.transforms ?? TemplateTransformsSchema.parse({ enabled: false, rules: [] }),
    revision: templateRevision(template),
    fields: templateScheduleFields(store, id),
  };
}

/**
 * Update field transform rules without replaying a browser; preserve history and reject stale or active-run edits.
 */
export function saveTransformSettings(
  store: DatasetStore,
  id: string,
  input: unknown,
  expectedRevision: string
) {
  const transforms = TemplateTransformsSchema.parse(input);
  return store.transaction(() => {
    const template = store.getTemplate(id);
    if (!template) throw new Error('Saved template not found.');
    if (templateRevision(template) !== expectedRevision)
      throw new Error('The template changed. Reopen cleaning settings before saving.');
    if (
      store.schedules.forTemplate(id)?.activeToken ||
      store
        .listDatasets()
        .some((dataset) =>
          store.getRuns(dataset.id).some((run) => run.templateId === id && run.status === 'running')
        )
    )
      throw new Error('Finish or cancel the active run before editing field cleaning rules.');

    const fields = new Set(templateScheduleFields(store, id));
    for (const rule of transforms.rules) {
      if (!fields.has(rule.field)) {
        throw new Error(`Field “${rule.field}” does not exist in this template.`);
      }
    }

    return store.saveTemplate({
      ...template,
      transforms,
      updatedAt: new Date().toISOString(),
    });
  });
}

