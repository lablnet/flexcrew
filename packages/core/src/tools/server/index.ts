import { ServerLogsTool, ServerOverviewTool, ServerProcessesTool, ServerReadFileTool } from './readTools.js';
import { ServerPackagesTool, ServerServiceTool, ServerWriteFileTool } from './changeTools.js';
import { ServerWatchLogsTool } from './watchTool.js';
import { ServerRunTool } from './runTool.js';
import { RemoteMachinesTool } from './machinesTool.js';

export { SERVER_TOOL_NAMES } from './serverToolNames.js';
export {
  ServerLogsTool, ServerOverviewTool, ServerProcessesTool, ServerReadFileTool, ServerPackagesTool, ServerServiceTool,
  ServerWriteFileTool, ServerWatchLogsTool, ServerRunTool, RemoteMachinesTool,
};

/**
 * Tools that work on the user's saved remote machines (`docs/server-agent.md`). They are in the
 * global list, so Code and Cowork agents have them; roles with their own allow list (Chat, Design,
 * Diagram, Finance, DataHub, read-only specialists) do not.
 */
export const SERVER_TOOLS = [
  new RemoteMachinesTool(),
  new ServerOverviewTool(),
  new ServerLogsTool(),
  new ServerProcessesTool(),
  new ServerServiceTool(),
  new ServerPackagesTool(),
  new ServerReadFileTool(),
  new ServerWriteFileTool(),
  new ServerRunTool(),
  new ServerWatchLogsTool(),
];
