import {
  getMcpServer,
  getMcpServerScope,
  listMcpServers,
  removeMcpServer,
  upsertMcpServer,
} from '../mcp/store.js';
import { getMcpTransport, type MCPServerConfig, type McpConfigScope } from '../../types/mcp.js';
import type {
  ConnectorInstallInput,
  ConnectorInstance,
  ConnectorPreset,
} from '../../types/connectors.js';
import { connectorCatalog, getConnectorPreset } from './catalog.js';
import { validateConnectorOAuth } from './oauth.js';

export class ConnectorService {
  /**
   * List all configured connectors for a project workspace.
   */
  static list(projectRoot: string): ConnectorInstance[] {
    const servers = listMcpServers(projectRoot);
    return Object.entries(servers).map(([name, config]) => {
      const scope = getMcpServerScope(projectRoot, name) ?? 'global';
      return this.toInstance(name, config, scope);
    });
  }

  /**
   * Get a single configured connector by name.
   */
  static get(projectRoot: string, name: string): ConnectorInstance | undefined {
    const config = getMcpServer(projectRoot, name);
    if (!config) return undefined;

    const scope = getMcpServerScope(projectRoot, name) ?? 'global';
    return this.toInstance(name, config, scope);
  }

  /**
   * Convert an internal MCP server config into a unified ConnectorInstance.
   */
  private static toInstance(
    name: string,
    config: MCPServerConfig,
    scope: McpConfigScope
  ): ConnectorInstance {
    const transport = getMcpTransport(config);
    const preset = this.detectPreset(name, config);
    const secretNames = Object.keys('url' in config ? (config.headers ?? {}) : (config.env ?? {}));

    return {
      name,
      presetId: preset?.id,
      scope,
      transport,
      command: 'command' in config ? config.command : undefined,
      args: 'args' in config ? config.args : undefined,
      cwd: 'cwd' in config ? config.cwd : undefined,
      url: 'url' in config ? config.url : undefined,
      secretNames,
      connected: false,
      tools: 0,
      failed: false,
    };
  }

  /**
   * Install or update a connector from user input or a catalog preset.
   */
  static install(projectRoot: string, input: ConnectorInstallInput): MCPServerConfig {
    if (!input.name || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(input.name)) {
      throw new Error(
        'Connector name must contain 1-100 alphanumeric characters, dots, hyphens, or underscores.'
      );
    }
    if (!['global', 'local'].includes(input.scope)) {
      throw new Error('Scope must be either "global" or "local".');
    }
    if (!['stdio', 'http', 'sse'].includes(input.transport)) {
      throw new Error(`Unsupported transport "${input.transport}".`);
    }

    const config = this.buildConfig(input);
    upsertMcpServer(projectRoot, input.name, config, input.scope);
    return config;
  }

  /**
   * Remove a connector from a specified scope.
   */
  static remove(projectRoot: string, name: string, scope: McpConfigScope): boolean {
    return removeMcpServer(projectRoot, name, scope);
  }

  /**
   * Assemble MCPServerConfig from preset and inputs.
   */
  static buildConfig(input: ConnectorInstallInput): MCPServerConfig {
    const preset = input.presetId ? getConnectorPreset(input.presetId) : undefined;
    const transport = input.transport || preset?.transport || 'stdio';

    if (transport === 'stdio') {
      const command = input.command || preset?.command;
      if (!command?.trim()) {
        throw new Error('Executable command is required for stdio transport.');
      }
      const args = input.args ?? preset?.defaultArgs ?? [];
      return {
        transport: 'stdio',
        command: command.trim(),
        args: Array.isArray(args) ? args : [],
        cwd: input.cwd?.trim() || undefined,
        env: input.secrets ?? {},
      };
    }

    const url = input.url || preset?.defaultUrl;
    if (!url?.trim()) {
      throw new Error('Server URL is required for HTTP/SSE transport.');
    }

    return {
      transport: transport === 'sse' ? 'sse' : 'http',
      url: url.trim(),
      headers: input.secrets ?? {},
      oauth: input.oauth ? validateConnectorOAuth(input.oauth) : undefined,
    };
  }

  /**
   * Detect which catalog preset matches a given server config.
   */
  static detectPreset(name: string, config: MCPServerConfig): ConnectorPreset | undefined {
    const exactNameMatch = getConnectorPreset(name.toLowerCase());
    if (exactNameMatch) return exactNameMatch;

    if ('args' in config && Array.isArray(config.args)) {
      const argsStr = config.args.join(' ');
      for (const preset of connectorCatalog) {
        if (preset.id === 'custom') continue;
        const mainPackage = preset.defaultArgs?.find((arg) => !arg.startsWith('-'));
        if (mainPackage && argsStr.includes(mainPackage)) {
          return preset;
        }
      }
    }

    return getConnectorPreset('custom');
  }
}
