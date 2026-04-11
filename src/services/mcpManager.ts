import { StructuredTool } from '@langchain/core/tools';
import { McpConnection, McpConnectionInfo } from './mcpClient.js';
import { listMcpServers } from './mcpStore.js';
import { createMcpLangChainTools } from '../tools/mcp/mcpToolFactory.js';
import { MCPServerConfig } from '../types/mcp.js';

export class McpManager {
  private projectRoot: string;
  private connections: McpConnection[] = [];
  private tools: StructuredTool[] = [];
  private loadErrors: string[] = [];

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot;
  }

  get loaded(): McpConnection[] {
    return this.connections.filter((c) => c.isConnected);
  }

  getTools(): StructuredTool[] {
    return this.tools;
  }

  getErrors(): string[] {
    return this.loadErrors;
  }

  getConnection(serverName: string): McpConnection | undefined {
    return this.connections.find((c) => c.serverName === serverName);
  }

  async loadAll(): Promise<void> {
    await this.disconnectAll();
    this.loadErrors = [];

    const servers = listMcpServers(this.projectRoot);
    const entries = Object.entries(servers);
    if (entries.length === 0) {
      this.tools = [];
      return;
    }

    const connections: McpConnection[] = [];
    const tools: StructuredTool[] = [];

    for (const [name, config] of entries) {
      const connection = new McpConnection(name, config);
      connections.push(connection);
      try {
        await connection.connect();
        tools.push(...createMcpLangChainTools(connection, connection.getTools()));
      } catch (err: any) {
        this.loadErrors.push(err?.message || String(err));
      }
    }

    this.connections = connections;
    this.tools = tools;
  }

  async reload(): Promise<void> {
    await this.loadAll();
  }

  async callTool(
    serverName: string,
    toolName: string,
    args: Record<string, unknown> = {}
  ): Promise<string> {
    let connection = this.getConnection(serverName);

    if (!connection || !connection.isConnected) {
      const servers = listMcpServers(this.projectRoot);
      const config = servers[serverName];
      if (!config) {
        throw new Error(
          `MCP server "${serverName}" is not configured. Configured: ${Object.keys(servers).join(', ') || '(none)'}`
        );
      }
      connection = new McpConnection(serverName, config);
      await connection.connect();
      this.connections.push(connection);
    }

    return connection.callTool(toolName, args);
  }

  getStatus(): McpConnectionInfo[] {
    return this.connections.map((c) => c.getInfo());
  }

  async disconnectAll(): Promise<void> {
    await Promise.all(this.connections.map((c) => c.disconnect()));
    this.connections = [];
    this.tools = [];
  }
}