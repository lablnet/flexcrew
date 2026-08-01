import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import { CoreTool } from '../base.js';

const fileInfoSchema = z.object({
  path: z.string().describe('Relative path of the file or directory')
});

export class FileInfoTool extends CoreTool<typeof fileInfoSchema> {
  name = 'file_info';
  description = 'Return metadata about a file or directory.';
  schema = fileInfoSchema;

  async _call({ path: filePath }: z.infer<typeof fileInfoSchema>): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'ls -l <path>');
    const full = this.workspace.resolve(filePath);
    if (this.workspace.isIgnored(full)) return '[ERROR] File is private or outside the workspace.';
    if (!fs.existsSync(full)) {
      return `[ERROR] Not found: ${filePath}`;
    }
    try {
      const st = fs.statSync(full);
      const kind = st.isDirectory() ? 'dir' : 'file';
      const size = st.size;
      return `${this.workspace.relative(full)} | ${kind} | ${size} bytes | modified: ${st.mtime.toISOString()}`;
    } catch (e: any) {
      return `[ERROR] ${e.message || e}`;
    }
  }
}
