import { z } from 'zod';
import { CoreTool } from '../base.js';

const listFilesSchema = z.object({
  path: z.string().optional().describe("Relative path to list (defaults to '.')")
});

export class ListFilesTool extends CoreTool<typeof listFilesSchema> {
  name = 'list_files';
  description = 'List files and directories in the project (or given relative path). Respects .gitignore and default ignore rules. Use this to explore the codebase structure.';
  schema = listFilesSchema;

  async _call({ path: dirPath = '.' }: z.infer<typeof listFilesSchema>): Promise<string> {
    try {
      const files = this.workspace.listFiles(dirPath === '.' ? undefined : dirPath);
      if (files.length === 0) {
        return 'No files found (or directory empty/ignored).';
      }
      const shown = files.slice(0, 80);
      let tree = shown.join('\n');
      if (files.length > 80) {
        tree += `\n... (${files.length - 80} more)`;
      }
      return `Files under ${dirPath}:\n${tree}`;
    } catch (e: any) {
      return `Error listing files: ${e.message || e}`;
    }
  }
}
