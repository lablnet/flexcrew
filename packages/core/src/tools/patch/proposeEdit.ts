import { z } from 'zod';
import { CoreTool } from '../base.js';
import { previewEdit } from '../../utils/diff.js';

const proposeEditSchema = z.object({
  path: z.string().describe('Relative path of the file to edit'),
  new_content: z.string().describe('The proposed full new content of the file')
});

export class ProposeEditTool extends CoreTool<typeof proposeEditSchema> {
  name = 'propose_edit';
  description = 'Propose a full-file replacement and return a unified diff for review. The agent should call this BEFORE writing if the change is large or risky.';
  schema = proposeEditSchema;

  async _call({ path: filePath, new_content }: z.infer<typeof proposeEditSchema>): Promise<string> {
    const ws = this.workspace;
    let original = ws.readFile(filePath);
    if (original.startsWith('[ERROR]')) {
      original = '';
    }
    const diff = previewEdit(original, new_content, filePath);
    return `Proposed edit for ${filePath}:\n\n\`\`\`diff\n${diff}\n\`\`\``;
  }
}
