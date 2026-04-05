import * as fs from 'fs';
import * as path from 'path';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class HooksCommand extends Command {
  name = 'hooks';
  help = 'List configured hooks in .agentbuild/hooks/.';

  async execute(ctx: CommandContext): Promise<string> {
    const hooksDir = path.join(ctx.agent.config.projectRoot, '.agentbuild', 'hooks');
    if (!fs.existsSync(hooksDir)) {
      return '[dim]No hooks directory. Create .agentbuild/hooks/ with pre-tool.js, post-tool.js, or post-edit.js[/dim]';
    }

    const files = fs.readdirSync(hooksDir).filter(f => f.endsWith('.js') || f.endsWith('.sh'));
    if (files.length === 0) {
      return '[dim]Hooks directory exists but is empty.[/dim]';
    }

    return `[bold]Hooks[/bold]\n${files.map(f => `  • ${f}`).join('\n')}`;
  }
}