import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import type { Command as SlashCommand } from './base.js';

export class PluginsCommand extends Command {
  name = 'plugins';
  help = 'List loaded plugins (from .agentbuild/plugins/ and --plugin-dir). Use /reload-plugins to refresh.';

  async execute(ctx: CommandContext): Promise<string> {
    const registry = ctx.ui.commandRegistry;
    const pluginCommands = registry.listCommands().filter((c: SlashCommand) => c.name.includes(':'));
    const lines = ['[bold]Plugins[/bold]', '[dim]Run /reload-plugins after adding or editing plugins.[/dim]'];

    if (pluginCommands.length === 0) {
      lines.push('[dim]No plugin commands loaded.[/dim]');
      lines.push('[dim]Add .agentbuild/plugins/<name>/ with .agentbuild-plugin/plugin.json + skills/[/dim]');
      lines.push('[dim]Or: agentbuild --plugin-dir ./my-plugin[/dim]');
      return lines.join('\n');
    }

    const byPlugin = new Map<string, string[]>();
    for (const cmd of pluginCommands) {
      const [plugin] = cmd.name.split(':');
      const list = byPlugin.get(plugin) || [];
      list.push(`/${cmd.name}`);
      byPlugin.set(plugin, list);
    }

    for (const [plugin, cmds] of [...byPlugin.entries()].sort()) {
      lines.push(`  [yellow]${plugin}[/yellow] — ${cmds.join(', ')}`);
    }

    return lines.join('\n');
  }
}
