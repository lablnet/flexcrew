import { CreateDirectoryTool } from './createDirectory.js';
import { DeletePathTool } from './deletePath.js';
import { MovePathTool } from './movePath.js';
import { FileInfoTool } from './fileInfo.js';

export const createDirectoryTool = new CreateDirectoryTool();
export const deletePathTool = new DeletePathTool();
export const movePathTool = new MovePathTool();
export const fileInfoTool = new FileInfoTool();

export const FS_TOOLS = [
  createDirectoryTool,
  deletePathTool,
  movePathTool,
  fileInfoTool
];
