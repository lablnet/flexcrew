import type { StepWrightStep, TabTemplate } from '../../types/datahub.js';

/** Infer observed value types and include declared extraction keys even when values are missing. */
export function inferDatasetSchema(
  rows: Array<Record<string, unknown>>,
  templates: TabTemplate[] = []
) {
  const schema: Record<string, 'string' | 'number' | 'boolean' | 'date'> = {};
  /** Include data keys from nested workflow steps without executing the browser. */
  const visit = (steps: StepWrightStep[]) =>
    steps.forEach((step) => {
      if (step.key) schema[step.key] = 'string';
      if (step.subSteps) visit(step.subSteps);
    });
  templates.forEach((template) => {
    visit(template.initSteps);
    visit(template.perPageSteps);
  });
  for (const row of rows)
    for (const [key, value] of Object.entries(row)) {
      if (value !== null && value !== undefined)
        schema[key] =
          typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
    }
  return schema;
}
