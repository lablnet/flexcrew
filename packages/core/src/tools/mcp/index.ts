import { McpCallTool } from './mcpCall.js';
import { ListMcpServersTool } from './listMcpServers.js';

export const mcpCallTool = new McpCallTool();
export const listMcpServersTool = new ListMcpServersTool();

export const MCP_TOOLS = [mcpCallTool, listMcpServersTool];
