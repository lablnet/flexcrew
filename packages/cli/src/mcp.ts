import { Command } from 'commander';
import {
  addMcpServer,
  getMcpServer,
  listMcpServers,
  removeMcpServer,
} from '@agentbuild/core/services/mcp/store.js';
import {
  getLocalMcpConfigPath,
  getMcpConfigPath,
} from '@agentbuild/core/paths/agentbuildPaths.js';
import type { McpConfigScope } from '@agentbuild/core/services/mcp/store.js';
import { getMcpTransport, MCPHttpConfig, MCPStdioConfig } from '@agentbuild/core/types/mcp.js';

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

function formatServer(name: string, config: MCPStdioConfig | import('@agentbuild/core/types/mcp.js').MCPHttpConfig): string {
  const transport = getMcpTransport(config);
  if ('url' in config) {
    const headerKeys = Object.keys(config.headers || {});
    const headerInfo = headerKeys.length ? ` headers=${headerKeys.join(',')}` : '';
    return `${name} (${transport} ${config.url}${headerInfo})`;
  }
  const args = config.args?.length ? ` ${config.args.join(' ')}` : '';
  return `${name} (stdio ${config.command}${args})`;
}

export function registerMcpCommands(program: Command): void {
  const mcp = program
    .command('mcp')
    .description('Manage MCP (Model Context Protocol) servers');

  mcp
    .command('add <name> [target...]')
    .description('Add an MCP server (stdio command or HTTP URL)')
    .option('--transport <type>', 'stdio, http, or sse', 'stdio')
    .option('--header <header>', 'HTTP header as "Name: value" (repeatable)', collect, [])
    .option('--env <pair>', 'Environment variable as KEY=value (repeatable)', collect, [])
    .option('--cwd <path>', 'Working directory for stdio transport')
    .option('--local', 'Save to <project>/.agentbuild/mcp.json instead of the global store')
    .option('--project <path>', 'Project root')
    .action((name: string, target: string[], opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const scope: McpConfigScope = opts.local ? 'local' : 'global';
      const transport = String(opts.transport || 'stdio').toLowerCase();

      try {
        if (transport === 'http' || transport === 'sse') {
          const url = target[target.length - 1];
          if (!url || !/^https?:\/\//i.test(url)) {
            console.error('Error: HTTP transport requires a URL, e.g. https://mcp.example.com/mcp');
            process.exit(1);
          }
          const config: MCPHttpConfig = {
            transport: transport as 'http' | 'sse',
            url,
            headers: parseHeaderPairs(opts.header || []),
          };
          addMcpServer(projectRoot, name, config, scope);
          console.log(`Added MCP server ${formatServer(name, config)} (${scope})`);
          return;
        }

        let commandArgs = target;
        const dashIndex = process.argv.indexOf('--');
        if (dashIndex >= 0) {
          commandArgs = process.argv.slice(dashIndex + 1);
        }

        const command = commandArgs[0];
        if (!command) {
          console.error(
            'Error: stdio transport requires a command.\n' +
              'Example: agentbuild mcp add airtable --transport stdio -- npx -y airtable-mcp-server'
          );
          process.exit(1);
        }

        const config: MCPStdioConfig = {
          transport: 'stdio',
          command,
          args: commandArgs.slice(1),
          env: parseEnvPairs(opts.env || []),
          cwd: opts.cwd,
        };
        addMcpServer(projectRoot, name, config, scope);
        console.log(`Added MCP server ${formatServer(name, config)} (${scope})`);
      } catch (e: any) {
        console.error(`Error: ${e.message || e}`);
        process.exit(1);
      }
    });

  mcp
    .command('list')
    .description('List configured MCP servers')
    .option('--project <path>', 'Project root')
    .action((opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const servers = listMcpServers(projectRoot);
      const names = Object.keys(servers);
      if (names.length === 0) {
        console.log('No MCP servers configured.');
        console.log(`Global config: ${getMcpConfigPath(projectRoot)}`);
        console.log(`Local config:  ${getLocalMcpConfigPath(projectRoot)}`);
        return;
      }
      for (const name of names.sort()) {
        console.log(formatServer(name, servers[name]));
      }
    });

  mcp
    .command('get <name>')
    .description('Show one MCP server configuration')
    .option('--project <path>', 'Project root')
    .action((name: string, opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const server = getMcpServer(projectRoot, name);
      if (!server) {
        console.error(`Error: MCP server "${name}" not found.`);
        process.exit(1);
      }
      console.log(JSON.stringify({ name, ...server }, null, 2));
    });

  mcp
    .command('remove <name>')
    .description('Remove an MCP server')
    .option('--local', 'Remove from <project>/.agentbuild/mcp.json (default: auto-detect scope)')
    .option('--project <path>', 'Project root')
    .action((name: string, opts: Record<string, any>) => {
      const projectRoot = opts.project || process.cwd();
      const scope: McpConfigScope | undefined = opts.local ? 'local' : undefined;
      const removed = removeMcpServer(projectRoot, name, scope);
      if (!removed) {
        console.error(`Error: MCP server "${name}" not found.`);
        process.exit(1);
      }
      console.log(`Removed MCP server "${name}".`);
    });
}

function collect(value: string, previous: string[]): string[] {
  return previous.concat([value]);
}