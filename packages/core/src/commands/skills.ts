import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { listSkills, readSkillFile } from '../services/skillLoader.js';

export class SkillsCommand extends Command {
  name = 'skills';
  help = 'List markdown skills or view a skill with /skills <name>.';
  usage = '[skill-name]';

  async execute(ctx: CommandContext): Promise<string> {
    const skills = listSkills(ctx.agent.config.projectRoot);
    if (skills.length === 0) {
      return '[dim]No skills yet. Use /skillify <name> to capture a workflow as SKILL.md.[/dim]';
    }

    if (ctx.args.length > 0) {
      const targetName = ctx.args[0].toLowerCase();
      const match = skills.find(s => s.name.toLowerCase() === targetName);
      if (match) {
        const parsed = readSkillFile(match.path);
        if (parsed) {
          return `[bold]Skill: ${match.name}[/bold]\n[dim]Location: ${match.path}[/dim]\n\n${parsed.body}`;
        }
      }
      return `[yellow]Skill "${ctx.args[0]}" not found.[/yellow] Available: ${skills.map(s => s.name).join(', ')}`;
    }

    const lines = ['[bold]Skills[/bold] (markdown instructions, auto-loaded on startup)\n'];
    for (const skill of skills) {
      lines.push(`• [bold]${skill.name}[/bold] — ${skill.description}`);
    }
    lines.push('\n[dim]Type /skills <name> to view full skill content.[/dim]');
    return lines.join('\n');
  }
}
