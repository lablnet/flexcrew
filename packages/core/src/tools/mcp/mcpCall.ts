import { z } from 'zod';
import { CoreTool } from '../base.js';
import { McpManager } from '../../services/mcp/manager.js';

const mcpCallSchema = z.object({
  server_name: z.string().describe('The name of the configured MCP server'),
  tool_name: z.string().describe('The name of the tool to execute on the server'),
  arguments: z.object({}).passthrough().optional().describe('JSON arguments/parameters to pass to the tool'),
});

export class McpCallTool extends CoreTool<typeof mcpCallSchema> {
  name = 'mcp_call';
  description =
    'Call a tool on an external MCP (Model Context Protocol) server configured in mcp.json ' +
    '(global: ~/.agentbuild/projects/<slug>/mcp.json, local: <project>/.agentbuild/mcp.json). ' +
    'Prefer the native mcp_<server>_<tool> tools when available.';
  schema = mcpCallSchema;

  async _call({
    server_name,
    tool_name,
    arguments: toolArgs = {},
  }: z.infer<typeof mcpCallSchema>): Promise<string> {
    const manager = new McpManager(this.workspace.root);
    try {
      return await manager.callTool(server_name, tool_name, toolArgs);
    } catch (e: any) {
      return `[ERROR] MCP tool execution failed: ${e.message || e}`;
    } finally {
      await manager.disconnectAll();
    }
  }
}