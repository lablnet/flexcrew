import { z } from 'zod';
import { CoreTool } from '../base.js';

const applySearchReplaceSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  old_string: z.string().describe('Exact block of text in the file to replace'),
  new_string: z.string().describe('New text to replace old_string with')
});

export class ApplySearchReplaceTool extends CoreTool<typeof applySearchReplaceSchema> {
  name = 'apply_search_replace';
  description = 'Precise search-and-replace. Same semantics as edit_file. Use this (or edit_file) for small targeted changes. Prefer propose_edit first for large/risky edits.';
  schema = applySearchReplaceSchema;

  async _call({ path: filePath, old_string, new_string }: z.infer<typeof applySearchReplaceSchema>): Promise<string> {
    return this.workspace.editFile(filePath, old_string, new_string);
  }
}
