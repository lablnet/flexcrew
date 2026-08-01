import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';

const deletePathSchema = z.object({
  path: z.string().describe('Relative path of the file or directory to delete'),
  recursive: z.boolean().optional().describe('Whether to recursively delete a directory, defaults to false')
});

export class DeletePathTool extends CoreTool<typeof deletePathSchema> {
  name = 'delete_path';
  description = 'Delete a file or directory. Set recursive=true only for directories you are sure about.';
  schema = deletePathSchema;

  async _call({ path: targetPath, recursive = false }: z.infer<typeof deletePathSchema>): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'rm <path>');
    const full = this.workspace.resolve(targetPath);
    if (!fs.existsSync(full)) {
      return `[ERROR] Path does not exist: ${targetPath}`;
    }
    if (this.workspace.isIgnored(full)) {
      return `[ERROR] Refusing to delete ignored path: ${targetPath}`;
    }
    const [approved, message] = await requestApproval('file_delete', `Delete path: ${targetPath}`);
    if (!approved) {
      return `[DENIED BY USER] Path deletion was denied: ${message || ''}`;
    }
    try {
      if (fs.statSync(full).isDirectory()) {
        fs.rmSync(full, { recursive, force: true });
      } else {
        fs.unlinkSync(full);
      }
      return `[OK] Deleted: ${targetPath}`;
    } catch (e: any) {
      return `[ERROR] Delete failed: ${e.message || e}`;
    }
  }
}
