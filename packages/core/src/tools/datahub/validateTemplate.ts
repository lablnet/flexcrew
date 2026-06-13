import { QualityRulesSchema } from '../../types/datahubQuality.js';
import {
  checkFieldQuality,
  assertFieldQuality,
  FieldQualityError,
} from '../../services/datahub/quality/checks.js';
import { getStorageProvider } from '../../services/storage/factory.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { TabTemplateSchema } from '../../types/datahub.js';
import { StepWrightRunner } from '../../services/datahub/stepwrightRunner.js';
import { assertExtractionRows } from '../../services/datahub/templateValidation.js';
import { withSourceNavigation } from '../../services/datahub/templatePreparation.js';

const validateSchema = z.object({
  url: z.string().url().optional(),
  template_id: z.string().optional(),
  quality_rules: QualityRulesSchema.optional(),
  templates: z.array(TabTemplateSchema).min(1),
});
export class ValidateTemplateTool extends CoreTool<typeof validateSchema> {
  name = 'validate_template';
  description =
    'Execute a candidate StepWright template against the visible browser and return real records or an error. Saves nothing. On errors or empty results inspect the page, repair selectors, and retry (at most 3 attempts).';
  schema = validateSchema;
  /** Return real candidate records or a validation error without persisting catalog entries. */
  async _call({
    templates,
    url,
    template_id,
    quality_rules,
  }: z.infer<typeof validateSchema>): Promise<string> {
    try {
      const existing = template_id ? await getStorageProvider().datahub.getTemplate(template_id) : null;
      if (template_id && !existing) throw new Error('Saved template not found.');
      const policy = existing ? existing.qualityRules : quality_rules;
      const sourceUrl = url ?? existing?.sourceUrl;
      const rows = await StepWrightRunner.runTemplates(
        sourceUrl ? withSourceNavigation(templates, sourceUrl) : templates
      );
      const qualityReport = policy?.enabled
        ? checkFieldQuality(rows, policy, sourceUrl ?? '')
        : undefined;
      assertFieldQuality(qualityReport);
      assertExtractionRows(rows);
      return JSON.stringify({
        valid: true,
        qualityReport,
        rowCount: rows.length,
        records: rows.slice(0, 20),
      });
    } catch (error) {
      return JSON.stringify({
        valid: false,
        ...(error instanceof FieldQualityError ? { qualityReport: error.report } : {}),
        error: error instanceof Error ? error.message : String(error),
        saved: false,
      });
    }
  }
}
