import { StructuredTool } from '@langchain/core/tools';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { McpConnection } from './client.js';
import { jsonSchemaToZod } from '../../tools/mcp/jsonSchemaToZod.js';

export function sanitizeMcpToolName(serverName: string, toolName: string): string {
  const combined = `mcp_${serverName}_${toolName}`;
  return combined
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 64);
}

export function createMcpLangChainTools(
  connection: McpConnection,
  tools: Tool[]
): StructuredTool[] {
  return tools.map((tool) => createMcpLangChainTool(connection, tool));
}

function createMcpLangChainTool(connection: McpConnection, tool: Tool): StructuredTool {
  const name = sanitizeMcpToolName(connection.serverName, tool.name);
  const description =
    (tool.description?.trim() || `MCP tool "${tool.name}" on server "${connection.serverName}".`) +
    ` [mcp:${connection.serverName}/${tool.name}]`;

  const schema = buildToolSchema(tool);

  return new (class extends StructuredTool<typeof schema> {
    name = name;
    description = description;
    schema = schema;

    async _call(input: z.infer<typeof schema>): Promise<string> {
      try {
        return await connection.callTool(tool.name, input as Record<string, unknown>);
      } catch (err: unknown) {
        return `[MCP ERROR] ${err instanceof Error ? err.message : String(err)}`;
      }
    }
  })();
}

function buildToolSchema(tool: Tool): z.ZodObject<z.ZodRawShape> {
  const inputSchema = (tool as Tool & { inputSchema?: unknown }).inputSchema;
  if (!inputSchema || typeof inputSchema !== 'object') {
    return z.object({}).passthrough();
  }

  const converted = jsonSchemaToZod(inputSchema);
  if (converted instanceof z.ZodObject) {
    return converted;
  }
  return z.object({ input: converted }).passthrough();
}
