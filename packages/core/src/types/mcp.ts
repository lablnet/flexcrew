export type McpConfigScope = 'global' | 'local';

export interface McpConnectionInfo {
  serverName: string;
  transport: string;
  toolCount: number;
  error?: string;
}

export type MCPTransportType = 'stdio' | 'http' | 'sse';

/** Stdio transport — spawns a local MCP server process. */
export interface MCPStdioConfig {
  transport?: 'stdio';
  command: string;
  args?: string[];
  env?: Record<string, string>;
  cwd?: string;
}

/** HTTP/SSE transport — connects to a remote MCP endpoint. */
export interface MCPHttpConfig {
  transport: 'http' | 'sse';
  url: string;
  headers?: Record<string, string>;
  /** Public native OAuth client. Endpoints are explicitly configured, never taken from tool output. */
  oauth?: ConnectorOAuthConfig;
}

export interface ConnectorOAuthConfig {
  clientId: string;
  authorizationUrl: string;
  tokenUrl: string;
  revocationUrl?: string;
  scopes?: string[];
}

export type MCPServerConfig = MCPStdioConfig | MCPHttpConfig;

export interface MCPConfigFile {
  mcpServers?: Record<string, MCPServerConfig>;
}

export function getMcpTransport(config: MCPServerConfig): MCPTransportType {
  if ('url' in config && config.url) {
    return config.transport === 'sse' ? 'sse' : 'http';
  }
  return 'stdio';
}

export function isStdioConfig(config: MCPServerConfig): config is MCPStdioConfig {
  return getMcpTransport(config) === 'stdio';
}

export function isHttpConfig(config: MCPServerConfig): config is MCPHttpConfig {
  return !isStdioConfig(config);
}

/** Normalize legacy configs that omit `transport`. */
export function normalizeMcpServerConfig(config: MCPServerConfig): MCPServerConfig {
  if (isHttpConfig(config)) {
    return {
      ...config,
      transport: config.transport === 'sse' ? 'sse' : 'http',
    };
  }
  return { ...config, transport: 'stdio' as const };
}
