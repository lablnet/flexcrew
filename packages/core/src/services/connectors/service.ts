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
import { getConnectorPreset } from './catalog.js';

export class ConnectorService {
  /**
   * List all configured connectors for a project workspace.
   */
  static list(projectRoot: string): ConnectorInstance[] {
    const servers = listMcpServers(projectRoot);
    return Object.entries(servers).map(([name, config]) => {
      const scope = getMcpServerScope(projectRoot, name) ?? 'global';
      const transport = getMcpTransport(config);
      const preset = this.detectPreset(name, config);
      const secretNames = Object.keys('url' in config ? config.headers ?? {} : config.env ?? {});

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
    });
  }

  /**
   * Get a single configured connector by name.
   */
  static get(projectRoot: string, name: string): ConnectorInstance | undefined {
    const config = getMcpServer(projectRoot, name);
    if (!config) return undefined;

    const scope = getMcpServerScope(projectRoot, name) ?? 'global';
    const transport = getMcpTransport(config);
    const preset = this.detectPreset(name, config);
    const secretNames = Object.keys('url' in config ? config.headers ?? {} : config.env ?? {});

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
      throw new Error('Connector name must contain 1-100 alphanumeric characters, dots, hyphens, or underscores.');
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
      if (argsStr.includes('@modelcontextprotocol/server-github')) return getConnectorPreset('github');
      if (argsStr.includes('@modelcontextprotocol/server-gitlab')) return getConnectorPreset('gitlab');
      if (argsStr.includes('@modelcontextprotocol/server-google-drive')) return getConnectorPreset('google-drive');
      if (argsStr.includes('@modelcontextprotocol/server-google-workspace')) return getConnectorPreset('google-workspace');
      if (argsStr.includes('@modelcontextprotocol/server-notion')) return getConnectorPreset('notion');
      if (argsStr.includes('@modelcontextprotocol/server-slack')) return getConnectorPreset('slack');
      if (argsStr.includes('@modelcontextprotocol/server-zoom')) return getConnectorPreset('zoom');
      if (argsStr.includes('@modelcontextprotocol/server-dropbox')) return getConnectorPreset('dropbox');
      if (argsStr.includes('@modelcontextprotocol/server-linear')) return getConnectorPreset('linear');
      if (argsStr.includes('@modelcontextprotocol/server-jira')) return getConnectorPreset('jira');
      if (argsStr.includes('@modelcontextprotocol/server-figma')) return getConnectorPreset('figma');
      if (argsStr.includes('@modelcontextprotocol/server-postgres')) return getConnectorPreset('postgres');
      if (argsStr.includes('@modelcontextprotocol/server-sqlite')) return getConnectorPreset('sqlite');
      if (argsStr.includes('@modelcontextprotocol/server-supabase')) return getConnectorPreset('supabase');
      if (argsStr.includes('@modelcontextprotocol/server-sentry')) return getConnectorPreset('sentry');
      if (argsStr.includes('@modelcontextprotocol/server-brave-search')) return getConnectorPreset('brave-search');
      if (argsStr.includes('@modelcontextprotocol/server-puppeteer')) return getConnectorPreset('puppeteer');
      if (argsStr.includes('@modelcontextprotocol/server-gmail')) return getConnectorPreset('gmail');
      if (argsStr.includes('@modelcontextprotocol/server-google-calendar')) return getConnectorPreset('google-calendar');
      if (argsStr.includes('@modelcontextprotocol/server-google-docs')) return getConnectorPreset('google-docs');
      if (argsStr.includes('@modelcontextprotocol/server-google-sheets')) return getConnectorPreset('google-sheets');
      if (argsStr.includes('@modelcontextprotocol/server-google-maps')) return getConnectorPreset('google-maps');
      if (argsStr.includes('airtable-mcp-server')) return getConnectorPreset('airtable');
      if (argsStr.includes('@modelcontextprotocol/server-clickup')) return getConnectorPreset('clickup');
      if (argsStr.includes('asana-mcp-server')) return getConnectorPreset('asana');
      if (argsStr.includes('@modelcontextprotocol/server-trello')) return getConnectorPreset('trello');
      if (argsStr.includes('@atlassian/confluence-mcp-server')) return getConnectorPreset('confluence');
      if (argsStr.includes('@modelcontextprotocol/server-discord')) return getConnectorPreset('discord');
      if (argsStr.includes('@stripe/mcp')) return getConnectorPreset('stripe');
      if (argsStr.includes('@modelcontextprotocol/server-hubspot')) return getConnectorPreset('hubspot');
      if (argsStr.includes('zendesk-mcp-server')) return getConnectorPreset('zendesk');
      if (argsStr.includes('@shopify/mcp-server')) return getConnectorPreset('shopify');
      if (argsStr.includes('@modelcontextprotocol/server-redis')) return getConnectorPreset('redis');
      if (argsStr.includes('@modelcontextprotocol/server-mongodb')) return getConnectorPreset('mongodb');
      if (argsStr.includes('@modelcontextprotocol/server-docker')) return getConnectorPreset('docker');
      if (argsStr.includes('@modelcontextprotocol/server-kubernetes')) return getConnectorPreset('kubernetes');
      if (argsStr.includes('@aws/mcp-server')) return getConnectorPreset('aws');
      if (argsStr.includes('@cloudflare/mcp-server-cloudflare')) return getConnectorPreset('cloudflare');
      if (argsStr.includes('@modelcontextprotocol/server-todoist')) return getConnectorPreset('todoist');
    }

    return getConnectorPreset('custom');
  }
}
