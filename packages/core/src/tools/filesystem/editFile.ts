import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';

const editFileSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  old_string: z.string().describe('Exact block of text in the file to replace'),
  new_string: z.string().describe('New text to replace old_string with')
});

export class EditFileTool extends CoreTool<typeof editFileSchema> {
  name = 'edit_file';
  description = 'Perform a precise edit by replacing the first occurrence of old_string with new_string. old_string must be an exact contiguous match. Make old_string unique enough.';
  schema = editFileSchema;

  async _call({ path: filePath, old_string, new_string }: z.infer<typeof editFileSchema>): Promise<string> {
    const [approved, message] = await requestApproval('file_edit', `Edit file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Edit file was denied: ${message || ''}`;
    }
    return this.workspace.editFile(filePath, old_string, new_string);
  }
}
