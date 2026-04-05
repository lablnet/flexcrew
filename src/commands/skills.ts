import * as fs from 'fs';
import * as path from 'path';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { Command as SlashCommand } from './base.js';

export class SkillsCommand extends Command {
  name = 'skills';
  help = 'List custom skills in .agentbuild/skills/.';

  async execute(ctx: CommandContext): Promise<string> {
    const skillsDir = path.join(ctx.agent.config.projectRoot, '.agentbuild', 'skills');
    if (!fs.existsSync(skillsDir)) {
      return '[dim]No skills yet. Use /skillify <name> to create one.[/dim]';
    }

    const files = fs.readdirSync(skillsDir).filter(f => f.endsWith('.js'));
    if (files.length === 0) {
      return '[dim]Skills directory exists but is empty.[/dim]';
    }

    const registered = ctx.ui.commandRegistry.listCommands()
      .filter((c: SlashCommand) => files.some(f => f.replace('.js', '') === c.name));

    const lines = ['[bold]Skills[/bold]'];
    for (const f of files) {
      const name = f.replace('.js', '');
      const reg = registered.find((c: SlashCommand) => c.name === name);
      lines.push(`  [yellow]/${name}[/yellow]${reg ? '' : ' [dim](not loaded — restart)[/dim]'}`);
    }
    return lines.join('\n');
  }
}