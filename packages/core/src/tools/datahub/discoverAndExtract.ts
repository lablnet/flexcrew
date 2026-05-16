import { QualityRulesSchema } from '../../types/datahubQuality.js';
import { checkFieldQuality, assertFieldQuality } from '../../services/datahub/quality/checks.js';
import { assertExtractionRows } from '../../services/datahub/templateValidation.js';
import { withSourceNavigation } from '../../services/datahub/templatePreparation.js';
import { inferDatasetSchema } from '../../services/datahub/schema.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getDatasetStore } from '../../services/datahub/datasetStore.js';
import { StepWrightRunner } from '../../services/datahub/stepwrightRunner.js';
import { TabTemplateSchema, TabTemplate } from '../../types/datahub.js';

const schema = z.object({
  quality_rules: QualityRulesSchema.optional().describe(
    'Optional quality rules requested by the user; checks all records before persistence.'
  ),
  url: z.string().url().describe('Target web page URL to inspect and extract'),
  instruction: z
    .string()
    .describe('What information to extract (e.g. "Get companies list with category")'),
  is_recurring: z
    .boolean()
    .default(false)
    .describe(
      'Deprecated compatibility flag. Never saves a template; use save_template only when the user asks.'
    ),
  dataset_name: z.string().optional().describe('Dataset name to store results under'),
  templates: z
    .array(TabTemplateSchema)
    .optional()
    .describe('Optional custom StepWright TabTemplate[] if already synthesized'),
});

/**
 * Tool for DataHub: Discovers page layout, synthesizes StepWright templates,
 * verifies extraction, and ingests records into the dataset store.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DiscoverAndExtractTool extends CoreTool<typeof schema> {
  name = 'discover_and_extract';
  description =
    'Execute explicit, validated selectors and persist the actual extracted records as a dataset. Rejects empty results. Never saves templates.';
  schema = schema;

  /** Execute explicit selectors and atomically persist usable dataset records without saving a template. */
  async _call({
    url,
    instruction,
    dataset_name,
    templates,
    quality_rules,
  }: z.infer<typeof schema>): Promise<string> {
    const store = getDatasetStore();
    const dsName = dataset_name || `Data from ${new URL(url).hostname}`;
    const datasetId = `ds-${randomUUID()}`;
    const runId = `run-${randomUUID()}`;

    // If specific StepWright templates were provided or synthesized:
    const activeTemplates: TabTemplate[] = templates || [];

    if (activeTemplates.length === 0) {
      return '[ERROR] Supply explicit StepWright templates matching the requested fields. Navigate to the URL with datahub_browser, snapshot the DOM, construct selectors and call validate_template first.';
    }
    const rows = await StepWrightRunner.runTemplates(withSourceNavigation(activeTemplates, url));
    const qualityReport = quality_rules?.enabled
      ? checkFieldQuality(rows, quality_rules, url)
      : undefined;
    assertFieldQuality(qualityReport);
    assertExtractionRows(rows);
    const now = new Date().toISOString();
    const fields = inferDatasetSchema(rows, activeTemplates);
    return store.transaction(() => {
      const id = datasetId;
      store.saveDataset({
        id,
        name: dsName,
        sourceUrl: url,
        schema: fields,
        createdAt: now,
        updatedAt: now,
      });
      store.saveRun({
        id: runId,
        datasetId: id,
        status: 'completed',
        qualityReport,
        rowCount: rows.length,
        summary: `Extracted ${rows.length} records from ${url}`,
        createdAt: now,
        completedAt: now,
      });
      store.saveItems(
        rows.map((data) => ({
          id: `item-${randomUUID()}`,
          datasetId: id,
          runId,
          data,
          createdAt: now,
        }))
      );
      return JSON.stringify({
        status: 'completed',
        qualityReport,
        datasetId: id,
        runId,
        rowCount: rows.length,
      });
    });
  }
}
