import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { z } from 'zod';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { getStorageProvider } from '../../services/storage/factory.js';
import { DatasetDiffEngine } from '../../services/datahub/diffEngine.js';
import { DataHubExportService } from '../../services/datahub/exportService.js';
import { ExportFormat } from '../../types/datahub.js';

const schema = z.object({
  dataset_id: z.string().describe('ID of the dataset to export'),
  format: z
    .enum(['xlsx', 'csv', 'tsv', 'json'])
    .default('xlsx')
    .describe('Deliverable export format'),
  filename: z.string().optional().describe('Optional custom export filename'),
  compare_with_previous: z
    .boolean()
    .default(true)
    .describe('If true, calculates deltas against previous run and attaches Summary sheet'),
});

/**
 * DataHub tool to export persisted records into the DataHub exports directory.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ExportDatasetTool extends CoreTool<typeof schema> {
  name = 'export_dataset';
  description =
    'Exports a DataHub dataset to XLSX (with summary KPIs & diff insights), CSV, TSV, or JSON in the persistent DataHub exports directory; returns the exact file path.';
  schema = schema;

  /** Export verified persisted rows to the DataHub exports directory and return the absolute path. */
  async _call({
    dataset_id,
    format,
    filename,
    compare_with_previous,
  }: z.infer<typeof schema>): Promise<string> {
    const datahub = getStorageProvider().datahub;
    const dataset = await datahub.getDataset(dataset_id);
    if (!dataset) {
      return `[ERROR] Dataset not found: ${dataset_id}`;
    }

    const allRuns = await datahub.listRuns(dataset_id);
    const runs = allRuns.filter((run) => run.status === 'completed');
    if (runs.length === 0) {
      return `[ERROR] No runs found for dataset: ${dataset_id}`;
    }

    const latestRun = runs[0];
    const items = await datahub.getItems(dataset_id, latestRun.id);
    const rows = items.map((it) => it.data);

    if (!rows.length)
      throw new Error(
        'Dataset has no extracted records. Fix selectors and rerun extraction before exporting.'
      );

    let diffResult: any = undefined;
    if (compare_with_previous && runs.length > 1) {
      const prevRun = runs[1];
      const prevItems = await datahub.getItems(dataset_id, prevRun.id);
      diffResult = DatasetDiffEngine.compareRuns(
        dataset_id,
        prevRun.id,
        prevItems,
        latestRun.id,
        items
      );
    }

    const outputsDir = path.join(getFlexCrewHome(), 'datahub', 'exports');
    const safeName = dataset.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const outName = filename
      ? `${path.basename(filename, path.extname(filename))}.${format}`
      : `${safeName}_${Date.now()}.${format}`;
    const outPath = path.join(outputsDir, outName);

    await DataHubExportService.exportDataset(
      format as ExportFormat,
      outPath,
      dataset.name,
      rows,
      diffResult
    );

    return JSON.stringify({
      status: 'exported',
      datasetId: dataset_id,
      rowCount: rows.length,
      path: outPath,
    });
  }
}
