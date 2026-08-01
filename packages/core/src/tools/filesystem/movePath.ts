import { remoteUnavailable } from '../remoteUnavailable.js';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';

const movePathSchema = z.object({
  src: z.string().describe('Relative path of the source file/directory'),
  dst: z.string().describe('Relative path of the destination')
});

export class MovePathTool extends CoreTool<typeof movePathSchema> {
  name = 'move_path';
  description = 'Move or rename a file or directory.';
  schema = movePathSchema;

  async _call({ src, dst }: z.infer<typeof movePathSchema>): Promise<string> {
    if (this.workspace.remote) return remoteUnavailable(this.name, 'mv <from> <to>');
    const fullSrc = this.workspace.resolve(src);
    const fullDst = this.workspace.resolve(dst);

    if (!fs.existsSync(fullSrc)) {
      return `[ERROR] Source does not exist: ${src}`;
    }
    if (this.workspace.isIgnored(fullSrc) || this.workspace.isIgnored(fullDst)) {
      return '[ERROR] Cannot move to/from ignored paths';
    }
    const [approved, message] = await requestApproval('path_move', `Move path: ${src} -> ${dst}`);
    if (!approved) {
      return `[DENIED BY USER] Path move was denied: ${message || ''}`;
    }

    try {
      fs.mkdirSync(path.dirname(fullDst), { recursive: true });
      // Using rename or copy+unlink fallback for cross-device moves
      try {
        fs.renameSync(fullSrc, fullDst);
      } catch (err) {
        fs.cpSync(fullSrc, fullDst, { recursive: true });
        fs.rmSync(fullSrc, { recursive: true, force: true });
      }
      return `[OK] Moved ${src} -> ${dst}`;
    } catch (e: any) {
      return `[ERROR] Move failed: ${e.message || e}`;
    }
  }
}
