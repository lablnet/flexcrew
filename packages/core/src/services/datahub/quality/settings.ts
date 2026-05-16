import { QualityRulesSchema } from '../../../types/datahubQuality.js';
import type { DatasetStore } from '../datasetStore.js';
import { templateRevision } from '../templateHistory.js';
import { templateScheduleFields } from '../schedules/service.js';

/** Return the versioned policy alongside the template revision used for optimistic UI updates. */
export function getQualitySettings(store: DatasetStore, id: string) {
  const template = store.getTemplate(id);
  if (!template) throw new Error('Saved template not found.');
  return {
    rules: template.qualityRules ?? QualityRulesSchema.parse({ enabled: false }),
    revision: templateRevision(template),
    fields: templateScheduleFields(store, id),
  };
}
/** Update policy metadata without replaying a browser; preserve history and reject stale or active-run edits. */
export function saveQualitySettings(
  store: DatasetStore,
  id: string,
  input: unknown,
  expectedRevision: string
) {
  const rules = QualityRulesSchema.parse(input);
  return store.transaction(() => {
    const template = store.getTemplate(id);
    if (!template) throw new Error('Saved template not found.');
    if (templateRevision(template) !== expectedRevision)
      throw new Error('The template changed. Reopen quality settings before saving.');
    if (
      store.schedules.forTemplate(id)?.activeToken ||
      store
        .listDatasets()
        .some((dataset) =>
          store.getRuns(dataset.id).some((run) => run.templateId === id && run.status === 'running')
        )
    )
      throw new Error('Finish or cancel the active run before editing quality rules.');
    const fields = new Set(templateScheduleFields(store, id));
    for (const field of [...rules.requiredFields, ...rules.urlFields])
      if (!fields.has(field)) throw new Error(`Field “${field}” does not exist in this template.`);
    return store.saveTemplate({
      ...template,
      qualityRules: rules,
      updatedAt: new Date().toISOString(),
    });
  });
}
