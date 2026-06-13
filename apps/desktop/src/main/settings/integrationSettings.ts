import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { getMcpServerScope, listMcpServers, upsertMcpServer, removeMcpServer } from '@flexcrew/core/services/mcp/store.js';
import { getMcpTransport, type MCPServerConfig } from '@flexcrew/core/types/mcp.js';
import { credentialPrefix } from '@flexcrew/core/services/mcp/credentials.js';
import { ConnectorService, getConnectorPreset, testConnectorConnection } from '@flexcrew/core';
import { desktopSettings } from './settingsService.js';
import { validateEndpoint } from './providerDiscovery.js';
import type { IntegrationSnapshot, McpSettingsInput } from '../../shared/types/settings.js';
import type { BootstrappedAgent } from '@flexcrew/core/types/bootstrap.js';

export class IntegrationSettingsService {
  private readonly plugins = new Map<string, IntegrationSnapshot['plugins'][number]>();
  constructor(private readonly runtime: () => BootstrappedAgent | null, private readonly root: () => string) {}

  snapshot(): IntegrationSnapshot {
    const root = this.root();
    const settings = desktopSettings.store.read();
    const servers = listMcpServers(root);
    const runtime = this.runtime();
    for (const plugin of runtime?.pluginHost.manager.loaded ?? []) this.plugins.set(plugin.rootDir, {
      name: plugin.manifest.name, version: plugin.manifest.version, description: plugin.manifest.description,
      root: plugin.rootDir, enabled: true, tools: plugin.tools.length, skills: plugin.skills.length,
    });
    const roots = new Set([...this.plugins.keys(), ...settings.disabledPlugins]);
    return {
      projectRoot: root,
      revision: createHash('sha256').update(JSON.stringify({ root, servers, revision: settings.revision })).digest('hex'),
      plugins: [...roots].map(root => ({ ...(this.plugins.get(root) ?? { name: path.basename(root), root, tools: 0, skills: 0 }), enabled: !settings.disabledPlugins.includes(root) })),
      servers: Object.entries(servers).map(([name, config]) => {
        const connection = runtime?.mcpHost.manager.getConnection(name);
        const preset = ConnectorService.detectPreset(name, config);
        return { name, presetId: preset?.id, scope: getMcpServerScope(root, name)!, transport: getMcpTransport(config),
          ...('url' in config ? { url: config.url } : { command: config.command, args: config.args, cwd: config.cwd }),
          secretNames: Object.keys('url' in config ? config.headers ?? {} : config.env ?? {}),
          status: runtime?.mcpHost.manager.getConnectionStatus(name) ?? 'disconnected',
          connected: !!connection?.isConnected, tools: connection?.getTools().length ?? 0, failed: !!connection?.lastError,
        };
      }),
    };
  }

  private assertRevision(revision: string): void {
    if (this.snapshot().revision !== revision) throw new Error('Integrations changed. Reload before saving.');
  }

  saveServer(input: McpSettingsInput): void {
    this.assertRevision(input.revision);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(input.name) || !['global', 'local'].includes(input.scope)) throw new Error('Use a server name containing letters, numbers, dots, hyphens or underscores.');
    if (!['stdio','http','sse'].includes(input.transport)) throw new Error('Unsupported transport.');
    const previous = listMcpServers(this.root())[input.name];
    const previousScope = getMcpServerScope(this.root(), input.name);
    if (previous && previousScope !== input.scope) throw new Error('Edit the existing scope, or use a different server name.');
    let secrets: Record<string, string> = previous && getMcpTransport(previous) === input.transport
      ? ('url' in previous ? previous.headers ?? {} : previous.env ?? {}) : {};
    if (input.secrets !== undefined) {
      if (typeof input.secrets !== 'object' || !input.secrets || Array.isArray(input.secrets)) throw new Error('Credentials must be a JSON object.');
      secrets = Object.fromEntries(Object.entries(input.secrets).map(([key, value]) => {
        if (!key || typeof value !== 'string' || value.length > 16384 || key.length > 256) throw new Error('Invalid credential field.');
        return [key, `${credentialPrefix}${desktopSettings.storeIntegrationSecret(value)}`];
      }));
    }
    const preset = input.presetId ? getConnectorPreset(input.presetId) : undefined;
    let config: MCPServerConfig;
    if (input.transport === 'stdio') {
      const command = (input.command || preset?.command)?.trim();
      if (!command || command.length > 2048 || (input.args && (!Array.isArray(input.args) || input.args.some(a => typeof a !== 'string')))) throw new Error('Enter an executable and an array of arguments.');
      const args = input.args ?? preset?.defaultArgs ?? [];
      config = { transport: 'stdio', command, args, cwd: input.cwd?.trim() || undefined, env: secrets };
    } else {
      const rawUrl = (input.url || preset?.defaultUrl)?.trim() ?? '';
      config = { transport: input.transport, url: validateEndpoint('compatible', rawUrl), headers: secrets };
    }
    upsertMcpServer(this.root(), input.name, config, input.scope);
  }

  async testServer(input: McpSettingsInput): Promise<import('@flexcrew/core').ConnectorTestResult> {
    const previous = listMcpServers(this.root())[input.name];
    const resolvedSecrets: Record<string, string> = {};
    if (previous) {
      const prevSecrets = 'url' in previous ? previous.headers ?? {} : previous.env ?? {};
      for (const [k, v] of Object.entries(prevSecrets)) {
        if (typeof v === 'string' && v.startsWith(credentialPrefix)) {
          const secretVal = desktopSettings.getIntegrationSecret(v.slice(credentialPrefix.length));
          if (secretVal) resolvedSecrets[k] = secretVal;
        } else if (typeof v === 'string') {
          resolvedSecrets[k] = v;
        }
      }
    }
    if (input.secrets) {
      for (const [k, v] of Object.entries(input.secrets)) {
        if (typeof v === 'string' && v.trim()) {
          resolvedSecrets[k] = v;
        }
      }
    }
    const preset = input.presetId ? getConnectorPreset(input.presetId) : undefined;
    const transport = input.transport || preset?.transport || 'stdio';
    let config: MCPServerConfig;
    if (transport === 'stdio') {
      const command = (input.command || preset?.command)?.trim();
      if (!command) throw new Error('Executable command is required.');
      const args = input.args ?? preset?.defaultArgs ?? [];
      config = { transport: 'stdio', command, args, cwd: input.cwd?.trim() || undefined, env: resolvedSecrets };
    } else {
      const rawUrl = (input.url || preset?.defaultUrl)?.trim();
      if (!rawUrl) throw new Error('Server URL is required.');
      config = { transport: transport === 'sse' ? 'sse' : 'http', url: rawUrl, headers: resolvedSecrets };
    }
    return testConnectorConnection(input.name, config, 10000);
  }

  removeServer(name: string, scope: 'global' | 'local', revision: string): void {
    this.assertRevision(revision);
    if (!['global', 'local'].includes(scope)) throw new Error('Invalid scope.');
    removeMcpServer(this.root(), name, scope);
  }

  togglePlugin(root: string, enabled: boolean, revision: string): void {
    this.assertRevision(revision);
    if (!this.snapshot().plugins.some(p => p.root === root)) throw new Error('Unknown plugin.');
    const settings = desktopSettings.store.read();
    const disabled = new Set(settings.disabledPlugins);
    if (enabled) disabled.delete(root); else disabled.add(root);
    desktopSettings.store.save({ ...settings, disabledPlugins: [...disabled] }, settings.revision);
  }
}
