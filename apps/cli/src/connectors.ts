import { Command } from 'commander';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ConnectorOAuth } from '@flexcrew/core/services/connectors/oauth.js';
import { getMcpServer, getMcpServerScope } from '@flexcrew/core/services/mcp/store.js';
import {
  ConnectorService,
  getConnectorCatalog,
  getConnectorPreset,
  testConnectorConnection,
} from '@flexcrew/core';
import { getLocalMcpConfigPath, getMcpConfigPath } from '@flexcrew/core/paths/flexcrewPaths.js';
import type { McpConfigScope } from '@flexcrew/core/types/mcp.js';
import type { ConnectorCategory, ConnectorInstallInput } from '@flexcrew/core/types/connectors.js';

function parseEnvPairs(values: string[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const pair of values) {
    const idx = pair.indexOf('=');
    if (idx <= 0) {
      throw new Error(`Invalid --env value "${pair}". Use KEY=value.`);
    }
    env[pair.slice(0, idx)] = pair.slice(idx + 1);
  }
  return env;
}

function parseHeaderPairs(values: string[]): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const pair of values) {
    const idx = pair.indexOf(':');
    if (idx <= 0) {
      throw new Error(`Invalid --header value "${pair}". Use "Name: value".`);
    }
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    if (!key) {
      throw new Error(`Invalid --header value "${pair}". Header name is required.`);
    }
    headers[key] = value;
  }
  return headers;
}

function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}

export function registerConnectorCommands(program: Command, commandName = 'connector'): void {
  const connector = program
    .command(commandName)
    .description('Manage connectors & MCP integrations');

  connector
    .command('catalog')
    .description('List available predefined connectors (presets)')
    .option(
      '--category <category>',
      'Filter by category (development, workspace, communication, knowledge, database)'
    )
    .action((opts: { category?: string }) => {
      const catalog = getConnectorCatalog();
      const filtered = opts.category
        ? catalog.filter((p) => p.category === opts.category?.toLowerCase())
        : catalog;

      console.log('\nAvailable Connectors:\n');
      for (const preset of filtered) {
        console.log(`  • ${preset.name.padEnd(20)} [${preset.id}] (${preset.category})`);
        console.log(`    ${preset.description}`);
        if (preset.fields.length > 0) {
          const reqFields = preset.fields
            .filter((f) => f.required)
            .map((f) => f.key)
            .join(', ');
          if (reqFields) {
            console.log(`    Required auth: ${reqFields}`);
          }
        }
        console.log();
      }
      console.log('Run "flexcrew connector info <id>" for setup guide and instructions.');
    });

  connector
    .command('info <id>')
    .description('Show setup guide and capabilities for a connector preset')
    .action((id: string) => {
      const preset = getConnectorPreset(id.toLowerCase());
      if (!preset) {
        console.error(
          `Error: Unknown connector preset "${id}". Run "flexcrew connector catalog" to see available presets.`
        );
        process.exit(1);
      }

      console.log(`\n=== ${preset.name} Connector (${preset.category}) ===\n`);
      console.log(`Description:  ${preset.description}`);
      console.log(`Transport:    ${preset.transport}`);
      if (preset.command) {
        console.log(`Command:      ${preset.command} ${(preset.defaultArgs || []).join(' ')}`);
      }
      if (preset.defaultUrl) {
        console.log(`Default URL:  ${preset.defaultUrl}`);
      }

      console.log('\nAgent Capabilities:');
      for (const cap of preset.capabilities) {
        console.log(`  • ${cap}`);
      }

      if (preset.fields.length > 0) {
        console.log('\nCredential Fields:');
        for (const field of preset.fields) {
          const req = field.required ? '(required)' : '(optional)';
          console.log(`  • ${field.key} ${req}: ${field.label}`);
          console.log(`    ${field.helpText}`);
          if (field.externalLink) {
            console.log(`    Link: ${field.externalLink.url}`);
          }
        }
      }

      console.log('\nSetup Instructions:');
      console.log(`Overview: ${preset.setupGuide.overview}\n`);
      for (const step of preset.setupGuide.steps) {
        console.log(`  Step ${step.step}: ${step.title}`);
        console.log(`    ${step.instruction}`);
        if (step.link) {
          console.log(`    Link: ${step.link.url}`);
        }
      }
      console.log(`\nTo install run: flexcrew connector add ${preset.id} --token <your-token>\n`);
    });

  connector
    .command('add <name> [target...]')
    .description('Add a connector from a preset or custom MCP server')
    .option('--preset <id>', 'Preset ID (e.g. github, gitlab, notion, slack)')
    .option('--token <value>', 'Quick token/secret for the primary credential')
    .option('--transport <type>', 'stdio, http, or sse')
    .option('--header <header>', 'HTTP header as "Name: value" (repeatable)', collect, [])
    .option('--env <pair>', 'Environment variable as KEY=value (repeatable)', collect, [])
    .option('--cwd <path>', 'Working directory for stdio transport')
    .option(
      '--oauth <json>',
      'Public native OAuth client: clientId, authorizationUrl, tokenUrl, scopes'
    )
    .option('--local', 'Save to <project>/.flexcrew/mcp.json instead of the global store')
    .option('--project <path>', 'Project root')
    .action(async (name: string, target: string[], opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const scope: McpConfigScope = opts.local ? 'local' : 'global';
      const presetId =
        opts.preset || (getConnectorPreset(name.toLowerCase()) ? name.toLowerCase() : undefined);
      const preset = presetId ? getConnectorPreset(presetId) : undefined;

      try {
        const secrets: Record<string, string> = {
          ...parseEnvPairs(opts.env || []),
          ...parseHeaderPairs(opts.header || []),
        };

        if (opts.token && preset) {
          const primaryField =
            preset.fields.find((f) => f.type === 'secret' && f.required) || preset.fields[0];
          if (primaryField) {
            secrets[primaryField.key] = opts.token;
          }
        }

        const transport = (opts.transport || preset?.transport || 'stdio').toLowerCase() as
          'stdio' | 'http' | 'sse';

        let command: string | undefined = preset?.command;
        let args: string[] | undefined = preset?.defaultArgs;
        let url: string | undefined = preset?.defaultUrl;

        if (transport === 'http' || transport === 'sse') {
          const targetUrl = target.length ? target[target.length - 1] : url;
          if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
            console.error('Error: HTTP transport requires a URL, e.g. https://mcp.example.com/mcp');
            process.exit(1);
          }
          url = targetUrl;
        } else {
          let commandArgs = target;
          const dashIndex = process.argv.indexOf('--');
          if (dashIndex >= 0) {
            commandArgs = process.argv.slice(dashIndex + 1);
          }
          if (commandArgs.length > 0) {
            command = commandArgs[0];
            args = commandArgs.slice(1);
          } else if (!command) {
            console.error(
              'Error: stdio transport requires a command or recognized preset.\n' +
                'Example: flexcrew connector add github --token ghp_...'
            );
            process.exit(1);
          }
        }

        const input: ConnectorInstallInput = {
          name,
          presetId: preset?.id,
          scope,
          transport,
          command,
          args,
          cwd: opts.cwd,
          url,
          secrets,
          oauth: opts.oauth ? JSON.parse(opts.oauth) : undefined,
        };

        const config = ConnectorService.install(projectRoot, input);
        console.log(
          `\n✓ Added connector "${name}" [preset: ${preset?.name ?? 'custom'}] (${scope})`
        );
        if ('command' in config) {
          console.log(`  Executable: ${config.command} ${(config.args || []).join(' ')}`);
        } else if ('url' in config) {
          console.log(`  URL: ${config.url}`);
        }
        if (Object.keys(secrets).length > 0) {
          console.log(`  Credentials: ${Object.keys(secrets).join(', ')}`);
        }
        console.log(`\nRun "flexcrew connector test ${name}" to verify tool connectivity.\n`);
      } catch (e: any) {
        console.error(`Error: ${e.message || e}`);
        process.exit(1);
      }
    });

  connector
    .command('list')
    .description('List configured connectors')
    .option('--project <path>', 'Project root')
    .action((opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const connectors = ConnectorService.list(projectRoot);

      if (connectors.length === 0) {
        console.log('No connectors configured.');
        console.log(`Global config: ${getMcpConfigPath(projectRoot)}`);
        console.log(`Local config:  ${getLocalMcpConfigPath(projectRoot)}`);
        console.log('Run "flexcrew connector catalog" to view available connectors.');
        return;
      }

      console.log('\nConfigured Connectors:\n');
      for (const c of connectors) {
        const presetLabel = c.presetId && c.presetId !== 'custom' ? `[${c.presetId}]` : '[custom]';
        const target = c.url || `${c.command || ''} ${(c.args || []).join(' ')}`.trim();
        const secrets = c.secretNames.length ? ` (auth: ${c.secretNames.join(', ')})` : '';
        console.log(
          `  • ${c.name.padEnd(20)} ${presetLabel.padEnd(12)} (${c.transport.toUpperCase()}, ${c.scope})`
        );
        console.log(`    Target: ${target}${secrets}`);
      }
      console.log();
    });

  connector
    .command('test <name>')
    .description('Test live connectivity and list discovered agent tools for a connector')
    .option('--project <path>', 'Project root')
    .action(async (name: string, opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const instance = ConnectorService.get(projectRoot, name);
      if (!instance) {
        console.error(`Error: Connector "${name}" not found.`);
        process.exit(1);
      }

      const config = getMcpServer(projectRoot, name)!;
      console.log(`Testing connection to "${name}"...`);

      const result = await testConnectorConnection(name, config, 10000, projectRoot);
      if (result.ok) {
        console.log(`\n✓ Connection successful! (${result.toolCount} tools discovered)\n`);
        for (const tool of result.toolNames) {
          console.log(`  • ${tool}`);
        }
        console.log();
      } else {
        console.error(`\n✗ Connection failed: ${result.error || 'Unknown error'}\n`);
        process.exit(1);
      }
    });

  for (const action of ['sign-in', 'sign-out'] as const) {
    connector
      .command(`${action} <name>`)
      .description(
        action === 'sign-in' ? 'Sign in to an HTTP OAuth connector' : 'Disconnect an OAuth account'
      )
      .option('--project <path>', 'Project root')
      .action(async (name: string, opts: { project?: string }) => {
        const root = opts.project || process.cwd();
        const config = getMcpServer(root, name);
        if (!config || !('url' in config) || !config.oauth)
          throw new Error('Configure a public native OAuth client first.');
        const oauth = new ConnectorOAuth(root, name, config);
        if (action === 'sign-out') await oauth.signOut();
        else
          await oauth.signIn(async (url) => {
            const command =
              process.platform === 'darwin'
                ? 'open'
                : process.platform === 'win32'
                  ? 'rundll32'
                  : 'xdg-open';
            const args =
              process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
            await promisify(execFile)(command, args);
          });
        console.log(
          action === 'sign-in' ? 'Connector account connected.' : 'Connector account disconnected.'
        );
      });
  }

  connector
    .command('remove <name>')
    .description('Remove a configured connector')
    .option('--local', 'Remove from <project>/.flexcrew/mcp.json (default: auto-detect scope)')
    .option('--project <path>', 'Project root')
    .action(async (name: string, opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const scope = opts.local ? 'local' : getMcpServerScope(projectRoot, name);
      const previous = getMcpServer(projectRoot, name);
      if (!scope || getMcpServerScope(projectRoot, name) !== scope)
        throw new Error('Connector was not found in the requested scope.');
      if (previous && 'url' in previous && previous.oauth)
        await new ConnectorOAuth(projectRoot, name, previous).signOut();
      const removed = ConnectorService.remove(projectRoot, name, scope);
      if (!removed) {
        console.error(`Error: Connector "${name}" not found.`);
        process.exit(1);
      }
      console.log(`Removed connector "${name}".`);
    });
}
