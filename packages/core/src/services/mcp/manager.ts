import { StructuredTool } from '@langchain/core/tools';
import { McpConnection, McpConnectionInfo } from './client.js';
import { listMcpServers } from './store.js';
import { createMcpLangChainTools } from '../../tools/mcp/mcpToolFactory.js';

export class McpManager {
  private projectRoot: string;
  private connections: McpConnection[] = [];
  private tools: StructuredTool[] = [];
  private loadErrors: string[] = [];
  private generation = 0;
  private revision = 0;
  private statuses = new Map<string, 'queued' | 'connecting' | 'connected' | 'failed'>();

  get toolRevision(): number {
    return this.revision;
  }

  getConnectionStatus(name: string) {
    return this.statuses.get(name) ?? 'disconnected';
  }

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
    const generation = ++this.generation;
    const previous = this.connections;
    this.connections = [];
    this.tools = [];
    this.loadErrors = [];
    this.statuses.clear();
    this.revision++;
    await Promise.all(previous.map((connection) => connection.disconnect()));
    if (generation !== this.generation) return;

    const servers = listMcpServers(this.projectRoot);
    const entries = Object.entries(servers);
    if (entries.length === 0) {
      this.tools = [];
      return;
    }

    const connections = entries.map(
      ([name, config]) => new McpConnection(name, config, this.projectRoot)
    );
    this.connections = connections; // Shutdown must also be able to cancel pending handshakes.
    for (const connection of connections) this.statuses.set(connection.serverName, 'queued');
    const results = connections.map(() => ({ tools: [] as StructuredTool[], error: '' }));
    let next = 0;
    const worker = async () => {
      while (generation === this.generation && next < connections.length) {
        const index = next++;
        const connection = connections[index];
        this.statuses.set(connection.serverName, 'connecting');
        try {
          await connection.connect();
          if (generation !== this.generation) return;
          results[index].tools = createMcpLangChainTools(connection, connection.getTools());
          this.statuses.set(connection.serverName, 'connected');
        } catch (err: unknown) {
          if (generation !== this.generation) return;
          results[index].error = err instanceof Error ? err.message : String(err);
          this.statuses.set(connection.serverName, 'failed');
        }
        // Publish complete snapshots in configuration order as each server finishes.
        this.tools = results.flatMap((result) => result.tools);
        this.loadErrors = results.flatMap((result) => (result.error ? [result.error] : []));
        this.revision++;
      }
    };
    await Promise.all(Array.from({ length: Math.min(5, connections.length) }, worker));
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
      if (!connection) {
        connection = new McpConnection(serverName, config, this.projectRoot);
        this.connections.push(connection);
      }
      await connection.connect();
    }

    return connection.callTool(toolName, args);
  }

  getStatus(): McpConnectionInfo[] {
    return this.connections.map((c) => c.getInfo());
  }

  async disconnectAll(): Promise<void> {
    this.generation++;
    this.revision++;
    this.statuses.clear();
    const previous = this.connections;
    this.connections = [];
    this.tools = [];
    await Promise.all(previous.map((connection) => connection.disconnect()));
  }
}
