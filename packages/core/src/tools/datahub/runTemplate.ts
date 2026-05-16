import { z } from 'zod';
import { CoreTool } from '../base.js';
import { runSavedTemplate } from '../../services/datahub/templateRunService.js';

export { runSavedTemplate } from '../../services/datahub/templateRunService.js';
const schema = z.object({ template_id: z.string(), dataset_id: z.string().optional() });

export class RunTemplateTool extends CoreTool<typeof schema> {
  name = 'run_template';
  description =
    'Run a saved template without LLM extraction. Reuses its dataset and adds a new run, preserving history. Does not create another template.';
  schema = schema;
  /** Delegate saved workflow execution to the application run service and return its outcome. */
  async _call({ template_id, dataset_id }: z.infer<typeof schema>): Promise<string> {
    return JSON.stringify(await runSavedTemplate(template_id, dataset_id));
  }
}
