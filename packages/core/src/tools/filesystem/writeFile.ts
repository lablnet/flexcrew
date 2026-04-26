import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';

const writeFileSchema = z.object({
  path: z.string().describe('Relative path of the file to write'),
  content: z.string().describe('Full content to write to the file')
});

export class WriteFileTool extends CoreTool<typeof writeFileSchema> {
  name = 'write_file';
  description = 'Write or overwrite a file with the given content. IMPORTANT: This replaces the entire file. Prefer edit_file for small targeted changes.';
  schema = writeFileSchema;

  async _call({ path: filePath, content }: z.infer<typeof writeFileSchema>): Promise<string> {
    const [approved, message] = await requestApproval('file_write', `Create/overwrite file: ${filePath}`);
    if (!approved) {
      return `[DENIED BY USER] Write file was denied: ${message || ''}`;
    }
    return this.workspace.writeFile(filePath, content);
  }
}
