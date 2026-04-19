import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ReloadMcpCommand extends Command {
  name = 'reload-mcp';
  aliases = ['mcp-reload'];
  help =
    'Reconnect MCP servers and refresh native MCP tools ' +
    '(loads ~/.agentbuild/projects/<slug>/mcp.json + <project>/.agentbuild/mcp.json).';

  async execute(ctx: CommandContext): Promise<string> {
    if (!ctx.reloadMcp) {
      return '[red]MCP reload is only available in the TUI session.[/red]';
    }
    return ctx.reloadMcp();
  }
}
