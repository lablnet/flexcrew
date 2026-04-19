import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ReloadPluginsCommand extends Command {
  name = 'reload-plugins';
  aliases = ['reload'];
  help =
    'Reload plugins and MCP servers from disk without restarting ' +
    '(picks up .agentbuild/plugins, --plugin-dir, and both global + local mcp.json).';

  async execute(ctx: CommandContext): Promise<string> {
    if (!ctx.reloadExtensions) {
      return '[red]Extension reload is only available in the TUI session.[/red]';
    }
    return ctx.reloadExtensions();
  }
}
