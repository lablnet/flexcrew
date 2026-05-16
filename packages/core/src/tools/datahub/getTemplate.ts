import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getDatasetStore } from '../../services/datahub/datasetStore.js';

const readSchema = z.object({ template_id: z.string() });

export class GetTemplateTool extends CoreTool<typeof readSchema> {
  name = 'get_template';
  description = 'Read the exact persisted StepWright template JSON by its saved ID.';
  schema = readSchema;

  /** Return the exact persisted workflow JSON, or an explicit missing-template result. */
  async _call({ template_id }: z.infer<typeof readSchema>): Promise<string> {
    const template = getDatasetStore().getTemplate(template_id);
    return JSON.stringify(template ?? { error: `Template not found: ${template_id}` });
  }
}
