import { z } from 'zod';
import { CoreTool } from '../base.js';

const fileInfoSchema = z.object({
  path: z.string().describe('Relative path of the file or directory')
});

export class FileInfoTool extends CoreTool<typeof fileInfoSchema> {
  name = 'file_info';
  description = 'Return metadata about a file or directory.';
  schema = fileInfoSchema;

  async _call({ path: filePath }: z.infer<typeof fileInfoSchema>): Promise<string> {
    const full = this.workspace.resolve(filePath);
    if (this.workspace.isIgnored(full)) return '[ERROR] File is private or outside the workspace.';
    const io = this.workspace.io;
    if (!io.existsSync(full)) {
      return `[ERROR] Not found: ${filePath}`;
    }
    try {
      const st = io.detailsSync(full);
      const kind = st.isDirectory() ? 'dir' : 'file';
      return `${this.workspace.relative(full)} | ${kind} | ${st.size} bytes | modified: ${new Date(st.mtimeMs).toISOString()}`;
    } catch (e: any) {
      return `[ERROR] ${e.message || e}`;
    }
  }
}
