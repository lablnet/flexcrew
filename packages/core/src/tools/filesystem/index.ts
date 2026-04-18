import { ListFilesTool } from './listFiles.js';
import { ReadFileTool } from './readFile.js';
import { WriteFileTool } from './writeFile.js';
import { EditFileTool } from './editFile.js';
import { ProjectTreeTool } from './projectTree.js';
import { CreateDirectoryTool } from './createDirectory.js';
import { DeletePathTool } from './deletePath.js';
import { MovePathTool } from './movePath.js';
import { FileInfoTool } from './fileInfo.js';
import { ReadEnvExampleTool } from './readEnvExample.js';

export const listFilesTool = new ListFilesTool();
export const readFileTool = new ReadFileTool();
export const writeFileTool = new WriteFileTool();
export const editFileTool = new EditFileTool();
export const projectTreeTool = new ProjectTreeTool();
export const createDirectoryTool = new CreateDirectoryTool();
export const deletePathTool = new DeletePathTool();
export const movePathTool = new MovePathTool();
export const fileInfoTool = new FileInfoTool();
export const readEnvExampleTool = new ReadEnvExampleTool();

export const FILESYSTEM_TOOLS = [
  listFilesTool,
  readFileTool,
  writeFileTool,
  editFileTool,
  projectTreeTool,
  createDirectoryTool,
  deletePathTool,
  movePathTool,
  fileInfoTool,
  readEnvExampleTool,
];