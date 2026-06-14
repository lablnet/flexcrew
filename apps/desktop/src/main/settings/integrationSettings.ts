import { ConnectorTokenStore } from '@flexcrew/core/services/connectors/tokenStore.js';
import {
  ConnectorOAuth,
  validateConnectorOAuth,
} from '@flexcrew/core/services/connectors/oauth.js';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import {
  getMcpServerScope,
  listMcpServers,
  upsertMcpServer,
  removeMcpServer,
  getMcpConfigPath,
  getLocalMcpConfigPath,
} from '@flexcrew/core/services/mcp/store.js';
import {
  getMcpTransport,
  type MCPServerConfig,
  type MCPConfigFile,
} from '@flexcrew/core/types/mcp.js';
import { readJsonFile } from '@flexcrew/core/services/workspace/jsonFileStore.js';
import { credentialPrefix } from '@flexcrew/core/services/mcp/credentials.js';
import { ConnectorService, getConnectorPreset, testConnectorConnection } from '@flexcrew/core';
import { desktopSettings } from './settingsService.js';
import { validateEndpoint } from './providerDiscovery.js';
import type { IntegrationSnapshot, McpSettingsInput } from '../../shared/types/settings.js';
import type { BootstrappedAgent } from '@flexcrew/core/types/bootstrap.js';

export class IntegrationSettingsService {
  private readonly plugins = new Map<string, IntegrationSnapshot['plugins'][number]>();
  constructor(
    private readonly runtime: () => BootstrappedAgent | null,
    private readonly root: () => string
  ) {}

  snapshot(): IntegrationSnapshot {
    const root = this.root();
    const settings = desktopSettings.store.read();
    const servers = listMcpServers(root);
    const runtime = this.runtime();
    for (const plugin of runtime?.pluginHost.manager.loaded ?? [])
      this.plugins.set(plugin.rootDir, {
        name: plugin.manifest.name,
        version: plugin.manifest.version,
        description: plugin.manifest.description,
        root: plugin.rootDir,
        enabled: true,
        tools: plugin.tools.length,
        skills: plugin.skills.length,
      });
    const roots = new Set([...this.plugins.keys(), ...settings.disabledPlugins]);
    return {
      projectRoot: root,
      revision: createHash('sha256')
        .update(JSON.stringify({ root, servers, revision: settings.revision }))
        .digest('hex'),
      plugins: [...roots].map((root) => ({
        ...(this.plugins.get(root) ?? { name: path.basename(root), root, tools: 0, skills: 0 }),
        enabled: !settings.disabledPlugins.includes(root),
      })),
      servers: Object.entries(servers).map(([name, config]) => {
        const connection = runtime?.mcpHost.manager.getConnection(name);
        const preset = ConnectorService.detectPreset(name, config);
        return {
          name,
          presetId: preset?.id,
          scope: getMcpServerScope(root, name)!,
          transport: getMcpTransport(config),
          ...('url' in config
            ? { url: config.url, oauth: config.oauth }
            : { command: config.command, args: config.args, cwd: config.cwd }),
          secretNames: Object.keys('url' in config ? (config.headers ?? {}) : (config.env ?? {})),
          status: runtime?.mcpHost.manager.getConnectionStatus(name) ?? 'disconnected',
          connected: !!connection?.isConnected,
          tools: connection?.getTools().length ?? 0,
          failed: !!connection?.lastError,
        };
      }),
    };
  }

  private assertRevision(revision: string): void {
    if (this.snapshot().revision !== revision)
      throw new Error('Integrations changed. Reload before saving.');
  }

  private sameCredentialTarget(a: MCPServerConfig, b: MCPServerConfig): boolean {
    if ('url' in a && 'url' in b) return a.url === b.url;
    return (
      'command' in a &&
      'command' in b &&
      a.command === b.command &&
      a.cwd === b.cwd &&
      JSON.stringify(a.args ?? []) === JSON.stringify(b.args ?? [])
    );
  }

  /** Retain shared references in either config scope, including a shadowed global entry. */
  private cleanupCredentials(previous?: MCPServerConfig): void {
    if (!previous) return;
    const configurations = [
      getMcpConfigPath(this.root()),
      getLocalMcpConfigPath(this.root()),
    ].flatMap((filename) =>
      Object.values(readJsonFile<MCPConfigFile>(filename, { mcpServers: {} }).mcpServers ?? {})
    );
    const used = new Set(
      configurations.flatMap((config) =>
        Object.values('url' in config ? (config.headers ?? {}) : (config.env ?? {}))
      )
    );
    for (const value of Object.values(
      'url' in previous ? (previous.headers ?? {}) : (previous.env ?? {})
    )) {
      if (value.startsWith(credentialPrefix) && !used.has(value))
        desktopSettings.removeIntegrationSecret(value.slice(credentialPrefix.length));
    }
  }

  saveServer(input: McpSettingsInput): void {
    this.assertRevision(input.revision);
    if (this.authorizing.has(input.name))
      throw new Error('Finish or cancel connector sign-in before editing.');
    if (
      !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(input.name) ||
      !['global', 'local'].includes(input.scope)
    )
      throw new Error(
        'Use a server name containing letters, numbers, dots, hyphens or underscores.'
      );
    if (!['stdio', 'http', 'sse'].includes(input.transport))
      throw new Error('Unsupported transport.');
    const previous = listMcpServers(this.root())[input.name];
    const previousScope = getMcpServerScope(this.root(), input.name);
    if (previous && previousScope !== input.scope)
      throw new Error('Edit the existing scope, or use a different server name.');
    let secrets: Record<string, string> =
      previous && getMcpTransport(previous) === input.transport
        ? 'url' in previous
          ? (previous.headers ?? {})
          : (previous.env ?? {})
        : {};
    if (input.secrets !== undefined) {
      if (typeof input.secrets !== 'object' || !input.secrets || Array.isArray(input.secrets))
        throw new Error('Credentials must be a JSON object.');
      for (const [key, value] of Object.entries(input.secrets)) {
        if (!key || typeof value !== 'string' || value.length > 16384 || key.length > 256)
          throw new Error('Invalid credential field.');
      }
      secrets = input.secrets;
    }
    const preset = input.presetId ? getConnectorPreset(input.presetId) : undefined;
    let config: MCPServerConfig;
    if (input.transport === 'stdio') {
      const command = (input.command || preset?.command)?.trim();
      if (
        !command ||
        command.length > 2048 ||
        (input.args &&
          (!Array.isArray(input.args) || input.args.some((a) => typeof a !== 'string')))
      )
        throw new Error('Enter an executable and an array of arguments.');
      const args = input.args ?? preset?.defaultArgs ?? [];
      config = {
        transport: 'stdio',
        command,
        args,
        cwd: input.cwd?.trim() || undefined,
        env: secrets,
      };
    } else {
      const rawUrl = (input.url || preset?.defaultUrl)?.trim() ?? '';
      config = {
        transport: input.transport,
        url: validateEndpoint('compatible', rawUrl),
        headers: secrets,
        oauth:
          input.oauth === null
            ? undefined
            : input.oauth
              ? validateConnectorOAuth(input.oauth)
              : previous && 'url' in previous
                ? previous.oauth
                : undefined,
      };
    }
    if (
      previous &&
      !this.sameCredentialTarget(previous, config) &&
      input.secrets === undefined &&
      Object.keys(secrets).length
    ) {
      throw new Error('Re-enter credentials when changing a connector endpoint or executable.');
    }
    const created: string[] = [];
    try {
      if (input.secrets !== undefined) {
        const protectedValues = Object.fromEntries(
          Object.entries(secrets).map(([key, value]) => {
            const id = desktopSettings.storeIntegrationSecret(value, this.root());
            created.push(id);
            return [key, `${credentialPrefix}${id}`];
          })
        );
        if ('url' in config) config.headers = protectedValues;
        else config.env = protectedValues;
      }
      upsertMcpServer(this.root(), input.name, config, input.scope);
    } catch (error) {
      for (const id of created) desktopSettings.removeIntegrationSecret(id);
      throw error;
    }
    this.cleanupCredentials(previous);
    if (
      previous &&
      'url' in previous &&
      previous.oauth &&
      JSON.stringify(previous) !== JSON.stringify(config)
    ) {
      new ConnectorTokenStore(this.root(), input.name, previous).clear();
    }
  }

  async testServer(input: McpSettingsInput): Promise<import('@flexcrew/core').ConnectorTestResult> {
    const previous = listMcpServers(this.root())[input.name];
    const resolvedSecrets: Record<string, string> = {};
    if (previous) {
      const prevSecrets = 'url' in previous ? (previous.headers ?? {}) : (previous.env ?? {});
      for (const [k, v] of Object.entries(prevSecrets)) {
        if (typeof v === 'string' && v.startsWith(credentialPrefix)) {
          const secretVal = desktopSettings.getIntegrationSecret(
            v.slice(credentialPrefix.length),
            this.root()
          );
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
      config = {
        transport: 'stdio',
        command,
        args,
        cwd: input.cwd?.trim() || undefined,
        env: resolvedSecrets,
      };
    } else {
      const rawUrl = (input.url || preset?.defaultUrl)?.trim();
      if (!rawUrl) throw new Error('Server URL is required.');
      config = {
        transport: transport === 'sse' ? 'sse' : 'http',
        url: rawUrl,
        headers: resolvedSecrets,
        oauth:
          input.oauth === null
            ? undefined
            : input.oauth
              ? validateConnectorOAuth(input.oauth)
              : previous && 'url' in previous
                ? previous.oauth
                : undefined,
      };
    }
    if (previous && !this.sameCredentialTarget(previous, config)) {
      if (input.secrets === undefined && Object.keys(resolvedSecrets).length)
        throw new Error(
          'Re-enter credentials before testing a changed connector endpoint or executable.'
        );
      if ('url' in config) config.headers = input.secrets ?? {};
      else config.env = input.secrets ?? {};
    }
    return testConnectorConnection(input.name, config, 10000, this.root());
  }

  private readonly authorizing = new Map<string, AbortController>();

  async authorize(
    name: string,
    revision: string,
    open: (url: string) => Promise<void>
  ): Promise<void> {
    this.assertRevision(revision);
    const root = this.root();
    const config = listMcpServers(root)[name];
    if (!config || !('url' in config) || !config.oauth)
      throw new Error('Configure HTTP OAuth before signing in.');
    if (this.authorizing.has(name)) throw new Error('Sign-in is already in progress.');
    const controller = new AbortController();
    this.authorizing.set(name, controller);
    try {
      await new ConnectorOAuth(root, name, config).signIn(open, controller.signal);
    } finally {
      this.authorizing.delete(name);
    }
    if (root !== this.root()) throw new Error('Workspace changed. Reopen the connector workspace.');
  }

  async disconnect(name: string, revision: string): Promise<void> {
    this.assertRevision(revision);
    this.authorizing.get(name)?.abort();
    const config = listMcpServers(this.root())[name];
    if (!config || !('url' in config) || !config.oauth)
      throw new Error('This connector does not use managed OAuth.');
    await this.runtime()?.mcpHost.manager.getConnection(name)?.disconnect();
    await new ConnectorOAuth(this.root(), name, config).signOut();
  }

  async removeServer(name: string, scope: 'global' | 'local', revision: string): Promise<void> {
    this.assertRevision(revision);
    this.authorizing.get(name)?.abort();
    const previous = listMcpServers(this.root())[name];
    if (previous && 'url' in previous && previous.oauth) await this.disconnect(name, revision);
    if (!['global', 'local'].includes(scope)) throw new Error('Invalid scope.');
    removeMcpServer(this.root(), name, scope);
    this.cleanupCredentials(previous);
  }

  togglePlugin(root: string, enabled: boolean, revision: string): void {
    this.assertRevision(revision);
    if (!this.snapshot().plugins.some((p) => p.root === root)) throw new Error('Unknown plugin.');
    const settings = desktopSettings.store.read();
    const disabled = new Set(settings.disabledPlugins);
    if (enabled) disabled.delete(root);
    else disabled.add(root);
    desktopSettings.store.save({ ...settings, disabledPlugins: [...disabled] }, settings.revision);
  }
}
