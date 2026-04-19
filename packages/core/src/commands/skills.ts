import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { listSkills } from '../services/skillLoader.js';

export class SkillsCommand extends Command {
  name = 'skills';
  help = 'List markdown skills in .agentbuild/skills/ (injected into the system prompt).';

  async execute(ctx: CommandContext): Promise<string> {
    const skills = listSkills(ctx.agent.config.projectRoot);
    if (skills.length === 0) {
      return '[dim]No skills yet. Use /skillify <name> to capture a workflow as SKILL.md.[/dim]';
    }

    const lines = ['[bold]Skills[/bold] (markdown instructions, auto-loaded on startup)'];
    for (const skill of skills) {
      lines.push(`  [yellow]${skill.name}[/yellow] — ${skill.description}`);
    }
    return lines.join('\n');
  }
}
