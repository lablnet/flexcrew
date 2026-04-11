import { Command } from '../commands/base.js';
import { CommandContext } from '../types/commands.js';
import { readSkillFile } from '../services/skillLoader.js';

export class PluginSkillCommand extends Command {
  readonly pluginName: string;
  readonly skillName: string;
  readonly skillPath: string;

  constructor(
    pluginName: string,
    skillName: string,
    skillPath: string,
    description: string
  ) {
    super();
    this.pluginName = pluginName;
    this.skillName = skillName;
    this.skillPath = skillPath;
    this.name = `${pluginName}:${skillName}`;
    this.help = description;
    this.usage = '[arguments]';
  }

  async execute(ctx: CommandContext): Promise<string | void> {
    const skill = readSkillFile(this.skillPath);
    if (!skill) {
      return `[red]Skill file missing:[/red] ${this.skillPath}`;
    }

    const argsText = ctx.args.join(' ').trim();
    const instructions = skill.body.replace(/\$ARGUMENTS/g, argsText || '(none)');

    ctx.ui.setProcessing(true, `Running /${this.name}...`);
    try {
      await ctx.agent.invoke(
        `Follow the plugin skill instructions below. Skill: ${this.pluginName}:${this.skillName}\n\n${instructions}`
      );
      const output = ctx.agent.getLastAiContent();
      if (output) {
        ctx.ui.appendHistory('\n' + output + '\n');
      }
    } catch (e: any) {
      return `[red]Skill failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}