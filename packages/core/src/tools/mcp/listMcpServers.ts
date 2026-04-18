import { z } from 'zod';
import { CoreTool } from '../base.js';
import { listMcpServers } from '../../services/mcp/store.js';
import { isHttpConfig, isStdioConfig } from '../../types/mcp.js';

const listMcpServersSchema = z.object({});

export class ListMcpServersTool extends CoreTool<typeof listMcpServersSchema> {
  name = 'list_mcp_servers';
  description =
    'List MCP servers configured in mcp.json (global and project-local). ' +
    'Use mcp_call or native mcp_<server>_<tool> tools to invoke them.';
  schema = listMcpServersSchema;

  async _call(): Promise<string> {
    const servers = listMcpServers(this.workspace.root);
    const entries = Object.entries(servers);

    if (entries.length === 0) {
      return [
        'No MCP servers configured.',
        'Add servers to ~/.agentbuild/projects/<slug>/mcp.json or <project>/.agentbuild/mcp.json.',
        'Example: GitHub, Playwright, Postgres, or custom MCP servers.',
      ].join('\n');
    }

    const lines = ['Configured MCP servers:'];
    for (const [name, cfg] of entries) {
      let transport = '(unknown transport)';
      if (isStdioConfig(cfg)) {
        transport = `stdio: ${cfg.command}${cfg.args?.length ? ` ${cfg.args.join(' ')}` : ''}`;
      } else if (isHttpConfig(cfg)) {
        transport = `${cfg.transport ?? 'http'}: ${cfg.url}`;
      }
      lines.push(`  - ${name}: ${transport}`);
    }

    lines.push('');
    lines.push('After /reload-plugins or restart, tools appear as mcp_<server>_<tool> or use mcp_call.');
    return lines.join('\n');
  }
}