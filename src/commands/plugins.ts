import * as fs from 'fs';
import * as path from 'path';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class PluginsCommand extends Command {
  name = 'plugins';
  help = 'List plugins in .agentbuild/plugins/.';

  async execute(ctx: CommandContext): Promise<string> {
    const pluginsDir = path.join(ctx.agent.config.projectRoot, '.agentbuild', 'plugins');
    if (!fs.existsSync(pluginsDir)) {
      return '[dim]No plugins directory. Add .js plugins to .agentbuild/plugins/[/dim]';
    }

    const files = fs.readdirSync(pluginsDir).filter(f => f.endsWith('.js'));
    if (files.length === 0) {
      return '[dim]Plugins directory exists but is empty.[/dim]';
    }

    return `[bold]Plugins[/bold]\n${files.map(f => `  • ${f}`).join('\n')}`;
  }
}