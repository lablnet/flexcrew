import { ListFilesTool } from './listFiles.js';
import { ReadFileTool } from './readFile.js';
import { WriteFileTool } from './writeFile.js';
import { EditFileTool } from './editFile.js';
import { GrepTool } from './grep.js';
import { ProjectTreeTool } from './projectTree.js';

export const listFilesTool = new ListFilesTool();
export const readFileTool = new ReadFileTool();
export const writeFileTool = new WriteFileTool();
export const editFileTool = new EditFileTool();
export const grepTool = new GrepTool();
export const projectTreeTool = new ProjectTreeTool();

export const FILE_TOOLS = [
  listFilesTool,
  readFileTool,
  writeFileTool,
  editFileTool,
  grepTool,
  projectTreeTool
];
