import { z } from 'zod';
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
    const fullSrc = this.workspace.resolve(src);
    const fullDst = this.workspace.resolve(dst);

    const io = this.workspace.io;
    if (!io.existsSync(fullSrc)) {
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
      io.mkdirSync(this.workspace.path.dirname(fullDst));
      // The disk (or the remote machine) moves it, across devices if it has to.
      io.moveSync(fullSrc, fullDst);
      return `[OK] Moved ${src} -> ${dst}`;
    } catch (e: any) {
      return `[ERROR] Move failed: ${e.message || e}`;
    }
  }
}
