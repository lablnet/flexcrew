import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { CoreTool } from './base.js';
import { Workspace } from '../core/workspace.js';
import { requestApproval } from './approval.js';

export function setWorkspace(ws: Workspace): void {
  CoreTool.setWorkspace(ws);
}

const createDirectorySchema = z.object({
  path: z.string().describe('Relative path of the directory to create')
});

export class CreateDirectoryTool extends CoreTool<typeof createDirectorySchema> {
  name = 'create_directory';
  description = 'Create a directory (and parents if needed).';
  schema = createDirectorySchema;

  async _call({ path: dirPath }: z.infer<typeof createDirectorySchema>): Promise<string> {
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

const deletePathSchema = z.object({
  path: z.string().describe('Relative path of the file or directory to delete'),
  recursive: z.boolean().optional().describe('Whether to recursively delete a directory, defaults to false')
});

export class DeletePathTool extends CoreTool<typeof deletePathSchema> {
  name = 'delete_path';
  description = 'Delete a file or directory. Set recursive=true only for directories you are sure about.';
  schema = deletePathSchema;

  async _call({ path: targetPath, recursive = false }: z.infer<typeof deletePathSchema>): Promise<string> {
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

const fileInfoSchema = z.object({
  path: z.string().describe('Relative path of the file or directory')
});

export class FileInfoTool extends CoreTool<typeof fileInfoSchema> {
  name = 'file_info';
  description = 'Return metadata about a file or directory.';
  schema = fileInfoSchema;

  async _call({ path: filePath }: z.infer<typeof fileInfoSchema>): Promise<string> {
    const full = this.workspace.resolve(filePath);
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

export const createDirectoryTool = new CreateDirectoryTool();
export const deletePathTool = new DeletePathTool();
export const movePathTool = new MovePathTool();
export const fileInfoTool = new FileInfoTool();

export const FS_TOOLS = [createDirectoryTool, deletePathTool, movePathTool, fileInfoTool];
