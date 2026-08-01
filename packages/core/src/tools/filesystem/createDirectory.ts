import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';

const createDirectorySchema = z.object({
  path: z.string().describe('Relative path of the directory to create')
});

export class CreateDirectoryTool extends CoreTool<typeof createDirectorySchema> {
  name = 'create_directory';
  description = 'Create a directory (and parents if needed).';
  schema = createDirectorySchema;

  async _call({ path: dirPath }: z.infer<typeof createDirectorySchema>): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'mkdir -p <path>');
    const full = this.workspace.resolve(dirPath);
    if (this.workspace.isIgnored(full)) {
      return `[ERROR] Refusing to create directory in ignored path: ${dirPath}`;
    }
    const [approved, message] = await requestApproval('dir_create', `Create directory: ${dirPath}`);
    if (!approved) {
      return `[DENIED BY USER] Directory creation was denied: ${message || ''}`;
    }
    try {
      fs.mkdirSync(full, { recursive: true });
      return `[OK] Created directory: ${this.workspace.relative(full)}`;
    } catch (e: any) {
      return `[ERROR] mkdir failed: ${e.message || e}`;
    }
  }
}
