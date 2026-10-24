import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { assertPrivateCapability, privacyConfiguration } from '../privacy/runtime.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import { resolveMcpValues } from './credentials.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { Tool } from '@modelcontextprotocol/sdk/types.js';
import { ConnectorOAuth } from '../connectors/oauth.js';
import {
  getMcpTransport,
  isHttpConfig,
  isStdioConfig,
  MCPServerConfig,
  McpConnectionInfo,
} from '../../types/mcp.js';

export type { McpConnectionInfo } from '../../types/mcp.js';

const CLIENT_INFO = { name: 'flexcrew', version: '0.1.0' };
const CONNECT_TIMEOUT_MS = 10_000;

export class McpConnection {
  readonly serverName: string;
  readonly config: MCPServerConfig;
  private client: Client | null = null;
  private transport:
    StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport | null = null;
  private tools: Tool[] = [];
  private connected = false;
  private connecting?: Promise<void>;
  private connectionController?: AbortController;
  lastError?: string;

  constructor(
    serverName: string,
    config: MCPServerConfig,
    private readonly projectRoot?: string
  ) {
    this.serverName = serverName;
    this.config = config;
  }

  get isConnected(): boolean {
    return this.connected;
  }

  getTools(): Tool[] {
    if (privacyConfiguration().privateMode) return [];
    return this.tools;
  }

  async connect(): Promise<void> {
    assertPrivateCapability('MCP servers and connectors');
    if (this.connected) return;
    if (this.connecting) return this.connecting;
    const request = this.connectOnce();
    this.connecting = request;
    try {
      await request;
    } finally {
      if (this.connecting === request) this.connecting = undefined;
    }
  }

  private async connectOnce(): Promise<void> {
    let transport: ReturnType<McpConnection['createTransport']>;
    try {
      transport = this.createTransport();
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to configure MCP server "${this.serverName}": ${this.lastError}`);
    }
    const controller = new AbortController();
    this.connectionController = controller;
    const client = new Client(CLIENT_INFO);
    this.transport = transport;
    this.client = client;
    const timer = setTimeout(
      () =>
        controller.abort(
          new Error(
            'MCP startup timed out after 10 seconds. Check the server command or connection and retry in Settings.'
          )
        ),
      CONNECT_TIMEOUT_MS
    );
    let onAbort!: () => void;
    const aborted = new Promise<never>((_resolve, reject) => {
      onAbort = () => reject(controller.signal.reason);
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    try {
      const result = await Promise.race([
        (async () => {
          const options = { signal: controller.signal, timeout: CONNECT_TIMEOUT_MS };
          await client.connect(transport, options);
          controller.signal.throwIfAborted();
          return client.listTools(undefined, options);
        })(),
        aborted,
      ]);
      if (controller.signal.aborted || this.client !== client)
        throw new Error('MCP connection was closed.');
      this.tools = result.tools || [];
      this.connected = true;
      this.lastError = undefined;
    } catch (err: any) {
      this.lastError = err?.message || String(err);
      await this.disconnect();
      throw new Error(`Failed to connect MCP server "${this.serverName}": ${this.lastError}`);
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', onAbort);
      if (this.connectionController === controller) this.connectionController = undefined;
    }
  }

  async callTool(toolName: string, args: Record<string, unknown>): Promise<string> {
    assertPrivateCapability('MCP servers and connectors');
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
    this.connectionController?.abort(new Error('MCP connection was closed.'));
    this.connectionController = undefined;
    this.connected = false;
    this.tools = [];
    const client = this.client;
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    // SDK stdio cleanup may wait for child termination. Never let it hold desktop startup indefinitely.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled([client?.close(), transport?.close()]),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 4500);
        }),
      ]);
    } finally {
      clearTimeout(timer);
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

  private createTransport():
    StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport {
    if (isHttpConfig(this.config)) {
      const headers = resolveMcpValues(this.config.headers, this.projectRoot);
      const oauth =
        this.config.oauth && this.projectRoot
          ? new ConnectorOAuth(this.projectRoot, this.serverName, this.config)
          : undefined;
      if (this.config.oauth && !oauth) throw new Error('OAuth connections require a workspace.');
      const expectedOrigin = new URL((this.config as import('../../types/mcp.js').MCPHttpConfig).url).origin;
      const hasStaticHeaders = Object.keys(headers).length > 0;
      const authenticatedFetch: typeof fetch | undefined = oauth || hasStaticHeaders
        ? async (input, init) => {
            const target = new URL(
              typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
            );
            if (target.origin !== expectedOrigin)
              throw new Error('Connector authentication cannot be sent to another origin.');
            const requestHeaders = new Headers(init?.headers ?? headers);
            if (oauth) {
              requestHeaders.set('Authorization', `Bearer ${await oauth.accessToken()}`);
            }
            return fetch(input, { ...init, headers: requestHeaders, redirect: 'error' });
          }
        : undefined;
      if (this.config.transport === 'sse')
        return new SSEClientTransport(new URL(this.config.url), {
          requestInit: { headers },
          fetch: authenticatedFetch,
        });
      return new StreamableHTTPClientTransport(new URL(this.config.url), {
        requestInit: { headers },
        fetch: authenticatedFetch,
      });
    }

    if (isStdioConfig(this.config)) {
      return new StdioClientTransport({
        command: this.config.command,
        args: this.config.args,
        env: resolveMcpValues(this.config.env, this.projectRoot),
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
