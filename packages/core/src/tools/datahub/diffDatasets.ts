import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getStorageProvider } from '../../services/storage/factory.js';
import { DatasetDiffEngine } from '../../services/datahub/diffEngine.js';

const schema = z.object({
  dataset_id: z.string().describe('ID of the dataset to compare'),
  run_a_id: z.string().optional().describe('First run ID (defaults to previous run)'),
  run_b_id: z.string().optional().describe('Second run ID (defaults to latest run)'),
  key_field: z
    .string()
    .optional()
    .describe('Optional primary key column name (e.g. url, sku, title)'),
});

/**
 * DataHub Tool to compare two extraction runs and generate delta insights.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DiffDatasetsTool extends CoreTool<typeof schema> {
  name = 'diff_datasets';
  description =
    'Compares two extraction runs of a dataset to find added, removed, and modified values with summary insights.';
  schema = schema;

  /** Compare complete persisted runs and format their added/removed/modified record summary. */
  async _call({
    dataset_id,
    run_a_id,
    run_b_id,
    key_field,
  }: z.infer<typeof schema>): Promise<string> {
    const datahub = getStorageProvider().datahub;
    const dataset = await datahub.getDataset(dataset_id);
    if (!dataset) return `[ERROR] Dataset not found: ${dataset_id}`;

    const runs = await datahub.listRuns(dataset_id);
    if (runs.length < 2 && (!run_a_id || !run_b_id)) {
      return `[NOTE] Dataset '${dataset.name}' only has ${runs.length} run. Need at least 2 runs to compare deltas.`;
    }

    const bId = run_b_id || runs[0].id;
    const aId = run_a_id || runs[1].id;

    const itemsA = await datahub.getItems(dataset_id, aId);
    const itemsB = await datahub.getItems(dataset_id, bId);

    const diff = DatasetDiffEngine.compareRuns(dataset_id, aId, itemsA, bId, itemsB, key_field);

    const output: string[] = [
      `### Delta Summary: ${dataset.name}`,
      `Comparing Run \`${aId}\` (${itemsA.length} records) vs \`${bId}\` (${itemsB.length} records):\n`,
      `* **Added:** ${diff.addedCount}`,
      `* **Removed:** ${diff.removedCount}`,
      `* **Modified:** ${diff.modifiedCount}\n`,
      `**Insights:**`,
      ...diff.summary.map((s) => `- ${s}`),
    ];

    return output.join('\n');
  }
}
