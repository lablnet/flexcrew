import { ServerLogsTool, ServerOverviewTool, ServerProcessesTool, ServerReadFileTool } from './readTools.js';
import { ServerPackagesTool, ServerServiceTool, ServerWriteFileTool } from './changeTools.js';
import { ServerWatchLogsTool } from './watchTool.js';

export { SERVER_TOOL_NAMES } from './serverToolNames.js';
export { ServerLogsTool, ServerOverviewTool, ServerProcessesTool, ServerReadFileTool, ServerPackagesTool, ServerServiceTool, ServerWriteFileTool, ServerWatchLogsTool };

/**
 * The Server agent's own tools, running on the chat's saved machine. Like the Finance tools they are
 * given only to that agent (`agent/graph/builder.ts`) and are deliberately not in the global tool list.
 */
export const SERVER_TOOLS = [
  new ServerOverviewTool(),
  new ServerLogsTool(),
  new ServerProcessesTool(),
  new ServerServiceTool(),
  new ServerPackagesTool(),
  new ServerReadFileTool(),
  new ServerWriteFileTool(),
  new ServerWatchLogsTool(),
];
