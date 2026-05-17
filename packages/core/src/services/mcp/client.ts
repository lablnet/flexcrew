import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { resolveMcpValues } from './credentials.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import {
  getMcpTransport,
  isHttpConfig,
  isStdioConfig,
  MCPServerConfig,
  McpConnectionInfo,
} from '../../types/mcp.js';

export type { McpConnectionInfo } from '../../types/mcp.js';

const CLIENT_INFO = { name: 'flexcrew', version: '0.1.0' };

export class McpConnection {
  readonly serverName: string;
  readonly config: MCPServerConfig;
  private client: Client | null = null;
  private transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport | null = null;
  private tools: Tool[] = [];
  private connected = false;
  lastError?: string;

  constructor(serverName: string, config: MCPServerConfig) {
    this.serverName = serverName;
    this.config = config;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  getTools(): Tool[] {
    return this.tools;
  }

  async connect(): Promise<void> {
    if (this.connected) return;

    const client = new Client(CLIENT_INFO);
    const transport = this.createTransport();
    this.transport = transport;
    this.client = client;

    try {
      await client.connect(transport);
      const result = await client.listTools();
      this.tools = result.tools || [];
      this.connected = true;
      this.lastError = undefined;
    } catch (err: any) {
      this.lastError = err?.message || String(err);
      await this.disconnect();
      throw new Error(`Failed to connect MCP server "${this.serverName}": ${this.lastError}`);
    }
  }

  async callTool(toolName: string, args: Record<string, unknown>): Promise<string> {
    if (!this.client || !this.connected) {
      throw new Error(`MCP server "${this.serverName}" is not connected.`);
    }

    const result = await this.client.callTool({
      name: toolName,
      arguments: args,
    });

    if (result.isError) {
      return `[MCP ERROR] ${formatToolContent(result.content)}`;
    }
    return formatToolContent(result.content);
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.tools = [];

    if (this.client) {
      try {
        await this.client.close();
      } catch {
        // ignore close errors
      }
      this.client = null;
    }

    if (this.transport) {
      try {
        await this.transport.close();
      } catch {
        // ignore close errors
      }
      this.transport = null;
    }
  }

  getInfo(): McpConnectionInfo {
    return {
      serverName: this.serverName,
      transport: getMcpTransport(this.config),
      toolCount: this.tools.length,
      error: this.lastError,
    };
  }

  private createTransport(): StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport {
    if (isHttpConfig(this.config)) {
      const headers = resolveMcpValues(this.config.headers);
      if (this.config.transport === 'sse') return new SSEClientTransport(new URL(this.config.url), { requestInit: { headers } });
      return new StreamableHTTPClientTransport(new URL(this.config.url), {
        requestInit: { headers },
      });
    }

    if (isStdioConfig(this.config)) {
      return new StdioClientTransport({
        command: this.config.command,
        args: this.config.args,
        env: resolveMcpValues(this.config.env),
        cwd: this.config.cwd,
      });
    }

    throw new Error(`Unsupported MCP transport for server "${this.serverName}".`);
  }
}

function formatToolContent(content: unknown): string {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((item: any) => {
        if (item?.type === 'text' && typeof item.text === 'string') {
          return item.text;
        }
        return JSON.stringify(item);
      })
      .join('\n');
  }
  return JSON.stringify(content);
}
