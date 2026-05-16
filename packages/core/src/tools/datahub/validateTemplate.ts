import { z } from 'zod';
import { CoreTool } from '../base.js';
import { TabTemplateSchema } from '../../types/datahub.js';
import { StepWrightRunner } from '../../services/datahub/stepwrightRunner.js';
import { assertExtractionRows } from '../../services/datahub/templateValidation.js';
import { withSourceNavigation } from '../../services/datahub/templatePreparation.js';

const validateSchema = z.object({
  url: z.string().url().optional(),
  templates: z.array(TabTemplateSchema).min(1),
});
export class ValidateTemplateTool extends CoreTool<typeof validateSchema> {
  name = 'validate_template';
  description =
    'Execute a candidate StepWright template against the visible browser and return real records or an error. Saves nothing. On errors or empty results inspect the page, repair selectors, and retry (at most 3 attempts).';
  schema = validateSchema;
  /** Return real candidate records or a validation error without persisting catalog entries. */
  async _call({ templates, url }: z.infer<typeof validateSchema>): Promise<string> {
    try {
      const rows = await StepWrightRunner.runTemplates(
        url ? withSourceNavigation(templates, url) : templates
      );
      assertExtractionRows(rows);
      return JSON.stringify({ valid: true, rowCount: rows.length, records: rows.slice(0, 20) });
    } catch (error) {
      return JSON.stringify({
        valid: false,
        error: error instanceof Error ? error.message : String(error),
        saved: false,
      });
    }
  }
}
