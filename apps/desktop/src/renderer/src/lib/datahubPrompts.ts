import type { ExtractionTemplate } from '@flexcrew/core/types/datahub.js';

/** Build the explicit user request used by the Repair with agent action. */
export function templateRepairPrompt(template: ExtractionTemplate): string {
  return `Repair saved template ${template.id} for ${template.sourceUrl}. Retrieve its JSON, navigate to the source URL, inspect a fresh DOM snapshot and fix the selectors. Validate with actual records, retrying at most three times. Only after validation succeeds, propose the repair for this same template ID with save_template. Tell me to review and approve the pending repair in the template inspector. Do not run the old template or claim it was replaced before approval. Stop and ask me to Resume if the browser is paused.`;
}
