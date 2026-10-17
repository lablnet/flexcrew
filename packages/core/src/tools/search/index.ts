import { TextSearchTool } from './textSearch.js';
import { FilenameSearchTool } from './filenameSearch.js';
import { SymbolSearchTool } from './symbolSearch.js';
import { GlobFindTool } from './globFind.js';
import { CodeIndexTool } from './codeIndex.js';

export const textSearchTool = new TextSearchTool();
export const filenameSearchTool = new FilenameSearchTool();
export const symbolSearchTool = new SymbolSearchTool();
export const globFindTool = new GlobFindTool();

export const SEARCH_TOOLS = [
  new CodeIndexTool(),
  textSearchTool,
  filenameSearchTool,
  symbolSearchTool,
  globFindTool
];
