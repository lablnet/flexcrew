import { QualityRulesSchema } from '../../types/datahubQuality.js';
import { TemplateTransformsSchema } from '../../types/datahubTransforms.js';
import { saveVerifiedTemplate } from '../../services/datahub/templateService.js';
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { TabTemplateSchema } from '../../types/datahub.js';

const schema = z.object({
  template_id: z
    .string()
    .optional()
    .describe(
      'Existing template ID to propose a verified repair for human review, only when requested'
    ),
  name: z.string().min(1),
  url: z.string().url(),
  description: z.string().optional(),
  templates: z.array(TabTemplateSchema).min(1),
  quality_rules: QualityRulesSchema.optional().describe(
    'Optional user-requested quality rules for a new template. Existing template rules are preserved.'
  ),
  transforms: TemplateTransformsSchema.optional().describe(
    'Optional field cleaning and normalization rules applied immediately after extraction.'
  ),
});

export class SaveTemplateTool extends CoreTool<typeof schema> {
  name = 'save_template';
  description =
    'Only when the user asks to save: execute and validate a StepWright template, then persist it. Rejects errors or empty records. Supply template_id to stage a verified repair for user review. The active template is unchanged until the user approves in the UI; pending_review is not a saved replacement.';
  schema = schema;

  /** Delegate validate-before-save behavior to the shared template service. */
  async _call(input: z.infer<typeof schema>): Promise<string> {
    return JSON.stringify(await saveVerifiedTemplate(input));
  }
}

export { GetTemplateTool } from './getTemplate.js';
export { ValidateTemplateTool } from './validateTemplate.js';
