import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { Workspace } from '../core/workspace.js';
import { requestApproval } from './approval.js';

let _workspace: Workspace | null = null;

export function setWorkspace(ws: Workspace): void {
  _workspace = ws;
}

function requireWorkspace(): Workspace {
  if (!_workspace) {
    throw new Error('Workspace required');
  }
  return _workspace;
}

export const createDirectoryTool = tool(
  async ({ path: dirPath }) => {
    const ws = requireWorkspace();
    const full = ws.resolve(dirPath);
    if (ws.isIgnored(full)) {
      return `[ERROR] Refusing to create directory in ignored path: ${dirPath}`;
    }
    const [approved, message] = await requestApproval('dir_create', `Create directory: ${dirPath}`);
    if (!approved) {
      return `[DENIED BY USER] Directory creation was denied: ${message || ''}`;
    }
    try {
      fs.mkdirSync(full, { recursive: true });
      return `[OK] Created directory: ${ws.relative(full)}`;
    } catch (e: any) {
      return `[ERROR] mkdir failed: ${e.message || e}`;
    }
  },
  {
    name: 'create_directory',
    description: 'Create a directory (and parents if needed).',
    schema: z.object({
      path: z.string().describe('Relative path of the directory to create')
    })
  }
);

export const deletePathTool = tool(
  async ({ path: targetPath, recursive = false }) => {
    const ws = requireWorkspace();
    const full = ws.resolve(targetPath);
    if (!fs.existsSync(full)) {
      return `[ERROR] Path does not exist: ${targetPath}`;
    }
    if (ws.isIgnored(full)) {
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
  },
  {
    name: 'delete_path',
    description: 'Delete a file or directory. Set recursive=true only for directories you are sure about.',
    schema: z.object({
      path: z.string().describe('Relative path of the file or directory to delete'),
      recursive: z.boolean().optional().describe('Whether to recursively delete a directory, defaults to false')
    })
  }
);

export const movePathTool = tool(
  async ({ src, dst }) => {
    const ws = requireWorkspace();
    const fullSrc = ws.resolve(src);
    const fullDst = ws.resolve(dst);

    if (!fs.existsSync(fullSrc)) {
      return `[ERROR] Source does not exist: ${src}`;
    }
    if (ws.isIgnored(fullSrc) || ws.isIgnored(fullDst)) {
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
  },
  {
    name: 'move_path',
    description: 'Move or rename a file or directory.',
    schema: z.object({
      src: z.string().describe('Relative path of the source file/directory'),
      dst: z.string().describe('Relative path of the destination')
    })
  }
);

export const fileInfoTool = tool(
  async ({ path: filePath }) => {
    const ws = requireWorkspace();
    const full = ws.resolve(filePath);
    if (!fs.existsSync(full)) {
      return `[ERROR] Not found: ${filePath}`;
    }
    try {
      const st = fs.statSync(full);
      const kind = st.isDirectory() ? 'dir' : 'file';
      const size = st.size;
      return `${ws.relative(full)} | ${kind} | ${size} bytes | modified: ${st.mtime.toISOString()}`;
    } catch (e: any) {
      return `[ERROR] ${e.message || e}`;
    }
  },
  {
    name: 'file_info',
    description: 'Return metadata about a file or directory.',
    schema: z.object({
      path: z.string().describe('Relative path of the file or directory')
    })
  }
);

export const FS_TOOLS = [createDirectoryTool, deletePathTool, movePathTool, fileInfoTool];
