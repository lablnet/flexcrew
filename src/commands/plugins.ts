import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { PluginManager } from '../plugins/PluginManager.js';

export class PluginsCommand extends Command {
  name = 'plugins';
  help = 'List plugins in .agentbuild/plugins/ (commands + tools).';

  async execute(ctx: CommandContext): Promise<string> {
    const manager = new PluginManager(ctx.agent.config.projectRoot);
    await manager.loadAll(ctx.agent.workspace);
    const plugins = manager.loaded;

    if (plugins.length === 0) {
      return '[dim]No plugins loaded. Add .agentbuild/plugins/<name>/index.js[/dim]';
    }

    const lines = ['[bold]Plugins[/bold]'];
    for (const plugin of plugins) {
      const cmdNames = plugin.commands.map(c => `/${c.name}`).join(', ') || '—';
      const toolNames = plugin.tools.map(t => t.name).join(', ') || '—';
      lines.push(
        `  [yellow]${plugin.manifest.name}[/yellow] — ${plugin.manifest.description || 'no description'}`
      );
      lines.push(`    commands: ${cmdNames}`);
      lines.push(`    tools: ${toolNames}`);
    }
    return lines.join('\n');
  }
}