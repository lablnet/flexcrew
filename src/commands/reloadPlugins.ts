import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ReloadPluginsCommand extends Command {
  name = 'reload-plugins';
  aliases = ['reload'];
  help = 'Reload plugins from disk without restarting (picks up new/changed .agentbuild/plugins and --plugin-dir).';

  async execute(ctx: CommandContext): Promise<string> {
    if (!ctx.reloadPlugins) {
      return '[red]Plugin reload is only available in the TUI session.[/red]';
    }
    return ctx.reloadPlugins();
  }
}