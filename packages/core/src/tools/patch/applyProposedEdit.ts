import { z } from 'zod';
import { CoreTool } from '../base.js';

const applyProposedEditSchema = z.object({
  path: z.string().describe('Relative path of the file'),
  new_content: z.string().describe('The verified full new content to write')
});

export class ApplyProposedEditTool extends CoreTool<typeof applyProposedEditSchema> {
  name = 'apply_proposed_edit';
  description = 'Apply a full replacement after the diff was reviewed (or in auto-approve mode). Prefer edit_file for small changes when possible.';
  schema = applyProposedEditSchema;

  async _call({ path: filePath, new_content }: z.infer<typeof applyProposedEditSchema>): Promise<string> {
    return this.workspace.writeFile(filePath, new_content);
  }
}
