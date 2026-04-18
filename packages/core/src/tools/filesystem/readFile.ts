import { z } from 'zod';
import { CoreTool } from '../base.js';

const readFileSchema = z.object({
  path: z.string().describe('Relative path of the file to read'),
  start_line: z.number().optional().describe('1-indexed start line (inclusive)'),
  end_line: z.number().optional().describe('1-indexed end line (inclusive)')
});

export class ReadFileTool extends CoreTool<typeof readFileSchema> {
  name = 'read_file';
  description = 'Read the contents of a file. For large files, use start_line and end_line (1-indexed) to read specific ranges.';
  schema = readFileSchema;

  async _call({ path: filePath, start_line, end_line }: z.infer<typeof readFileSchema>): Promise<string> {
    try {
      const content = this.workspace.readFile(filePath);
      if (content.startsWith('[ERROR]')) {
        return content;
      }
      if (start_line !== undefined || end_line !== undefined) {
        const lines = content.split('\n');
        const s = (start_line !== undefined ? start_line : 1) - 1;
        const e = end_line !== undefined ? end_line : lines.length;
        const subContent = lines.slice(s, e).join('\n');
        return `\`\`\` ${filePath} (lines ${(start_line || 1)}-${e})\n${subContent}\n\`\`\``;
      }
      return `\`\`\` ${filePath}\n${content}\n\`\`\``;
    } catch (e: any) {
      return `Error reading ${filePath}: ${e.message || e}`;
    }
  }
}
