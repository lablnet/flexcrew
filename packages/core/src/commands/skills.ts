import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getAgentSkillRegistry } from '../services/skills/agentSkills.js';

export class SkillsCommand extends Command {
  name = 'skills';
  help = 'List available skills or inspect a skill with /skills <name>.';
  usage = '[skill-name]';

  async execute(ctx: CommandContext): Promise<string> {
    const registry = getAgentSkillRegistry(ctx.agent);
    const skills = registry.listForRole(ctx.agent.role);

    if (skills.length === 0) {
      return '[dim]No skills available for current agent role. Use /skillify <name> to create one.[/dim]';
    }

    if (ctx.args.length > 0) {
      const targetName = ctx.args[0].toLowerCase();
      const match = skills.find(s => s.name.toLowerCase() === targetName);
      if (match) {
        const doc = registry.load(match);
        if (doc) {
          const runtime = match.runtime && match.runtime !== 'none' ? `\n[cyan]Runtime:[/cyan] ${match.runtime}` : '';
          const source = match.source ? `\n[dim]Source: ${match.source}[/dim]` : '';
          return `[bold]Skill: ${match.name}[/bold]${source}${runtime}\n[dim]Location: ${match.path}[/dim]\n\n${doc.body}`;
        }
      }
      return `[yellow]Skill "${ctx.args[0]}" not found.[/yellow] Available for your role: ${skills.map(s => s.name).join(', ')}`;
    }

    const lines = [`[bold]Available Skills for ${ctx.agent.role}[/bold] (${skills.length} available, loaded on-demand)\n`];
    for (const skill of skills) {
      const sourceTag = skill.source ? ` [dim](${skill.source})[/dim]` : '';
      lines.push(`• [bold]${skill.name}[/bold]${sourceTag} — ${skill.description}`);
    }
    lines.push('\n[dim]Type /skills <name> to view full skill content and instructions.[/dim]');
    return lines.join('\n');
  }
}
