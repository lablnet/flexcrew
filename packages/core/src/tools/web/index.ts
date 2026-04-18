import { WebSearchTool } from './webSearch.js';
import { ReadUrlTool } from './readUrl.js';

export const webSearchTool = new WebSearchTool();
export const readUrlTool = new ReadUrlTool();

export const WEB_TOOLS = [
  webSearchTool,
  readUrlTool
];
