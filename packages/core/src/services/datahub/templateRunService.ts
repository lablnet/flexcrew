import { checkFieldQuality, assertFieldQuality, qualitySummary } from './quality/checks.js';
import { applyFieldTransforms } from './transforms/transforms.js';
import type { QualityReport } from '../../types/datahubQuality.js';
import { runFailureStatus } from './operationErrors.js';
import { randomUUID } from 'node:crypto';
import { getStorageProvider } from '../storage/factory.js';
import type { DatasetStore } from './datasetStore.js';
import { StepWrightRunner } from './stepwrightRunner.js';
import { inferDatasetSchema } from './schema.js';
import { assertExtractionRows } from './templateValidation.js';
import { withSourceNavigation } from './templatePreparation.js';
import type { DataHubRunResult } from '../../types/datahub.js';

/**
 * Replay a saved template into its existing dataset and record the run outcome.
 * Running/failed runs are retained without replacing the last successful records.
 * @param templateId Persisted workflow ID.
 * @param datasetId Optional explicit destination dataset.
 * @param options Optional synchronous observer committed atomically with the initial run metadata.
 */
export async function runSavedTemplate(
  templateId: string,
  datasetId?: string,
  options: { onStarted?(datasetId: string, runId: string): void; store?: DatasetStore } = {}
): Promise<DataHubRunResult> {
  const store = options.store ?? getStorageProvider().datahub.getRawStore!();
  const template = store.getTemplate(templateId);
  if (!template) throw new Error(`StepWright template not found: ${templateId}`);
  const existing = datasetId
    ? store.getDataset(datasetId)
    : store.findDatasetByTemplate(template.id);
  if (datasetId && !existing) throw new Error(`Dataset not found: ${datasetId}`);
  const id = existing?.id || `ds-${randomUUID()}`;
  const runId = `run-${randomUUID()}`;
  const started = Date.now();
  const now = new Date().toISOString();
  const run = {
    id: runId,
    datasetId: id,
    templateId: template.id,
    status: 'running' as const,
    templateVersion: store.templateHistory.latest(template.id)?.version,
    rowCount: 0,
    createdAt: now,
  };
  store.transaction(() => {
    store.saveDataset({
      ...existing,
      id,
      name: existing?.name || template.name,
      templateId: template.id,
      sourceUrl: template.sourceUrl,
      schema: existing?.schema || template.schema,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    store.saveRun(run);
    // The owning schedule records its run ID in this transaction so crash recovery cannot lose the association.
    options.onStarted?.(id, runId);
  });
  let qualityReport: QualityReport | undefined;
  try {
    let rows = await StepWrightRunner.runTemplates(
      withSourceNavigation(template.templates, template.sourceUrl),
      { schema: template.schema }
    );
    if (template.transforms?.enabled) {
      rows = applyFieldTransforms(rows, template.transforms);
    }
    if (template.qualityRules?.enabled)
      qualityReport = checkFieldQuality(rows, template.qualityRules, template.sourceUrl);
    assertFieldQuality(qualityReport);
    assertExtractionRows(rows);
    const completedAt = new Date().toISOString();
    const durationMs = Date.now() - started;
    const summary =
      `Completed: ${rows.length} rows extracted.` +
      (qualityReport ? ` ${qualitySummary(qualityReport)}` : '');
    store.transaction(() => {
      store.saveDataset({
        ...store.getDataset(id)!,
        schema: inferDatasetSchema(rows, template.templates),
        updatedAt: completedAt,
      });
      store.saveItems(
        rows.map((data) => ({
          id: `item-${randomUUID()}`,
          datasetId: id,
          runId,
          data,
          createdAt: completedAt,
        }))
      );
      store.saveRun({
        ...run,
        status: 'completed',
        qualityReport,
        rowCount: rows.length,
        durationMs,
        summary,
        completedAt,
      });
    });
    return {
      status: 'completed',
      qualityReport,
      datasetId: id,
      runId,
      templateId: template.id,
      rowCount: rows.length,
      durationMs,
      summary,
    };
  } catch (error) {
    store.saveRun({
      ...run,
      status: runFailureStatus(error),
      qualityReport,
      durationMs: Date.now() - started,
      error: error instanceof Error ? error.message : String(error),
      completedAt: new Date().toISOString(),
    });
    throw error;
  }
}
