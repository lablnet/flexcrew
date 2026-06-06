import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getStorageProvider } from '../../services/storage/factory.js';

const schema = z.object({});

/**
 * DataHub Tool to list datasets, runs, and saved templates.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class ListDatasetsTool extends CoreTool<typeof schema> {
  name = 'list_datasets';
  description =
    'Lists all saved DataHub datasets, recent extraction runs, and saved StepWright templates.';
  schema = schema;

  /** Describe saved datasets, recent run counts, and reusable workflows from persistent storage. */
  async _call(): Promise<string> {
    const datahub = getStorageProvider().datahub;
    const datasets = await datahub.listDatasets();
    const templates = await datahub.listTemplates();

    if (datasets.length === 0 && templates.length === 0) {
      return 'No datasets or templates found in DataHub yet.';
    }

    const lines: string[] = ['### DataHub Datasets & Templates\n'];

    if (datasets.length > 0) {
      lines.push('**Datasets:**');
      for (const ds of datasets) {
        const runs = await datahub.listRuns(ds.id);
        const lastRun = runs[0];
        lines.push(
          `- **${ds.name}** (ID: \`${ds.id}\`) — ${lastRun ? `${lastRun.rowCount} records (Run: ${lastRun.id})` : 'No runs'}`
        );
      }
      lines.push('');
    }

    if (templates.length > 0) {
      lines.push('**Saved StepWright Templates:**');
      for (const tpl of templates) {
        lines.push(`- **${tpl.name}** (ID: \`${tpl.id}\`) — URL: ${tpl.sourceUrl}`);
      }
    }

    return lines.join('\n');
  }
}
