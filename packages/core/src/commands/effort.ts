import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { effortToTemperature } from '../config/effort.js';
import { EffortLevel } from '../types/core.js';

const LEVELS: EffortLevel[] = ['low', 'medium', 'high'];

export class EffortCommand extends Command {
  name = 'effort';
  help = 'Set reasoning effort (low, medium, high). Affects temperature.';
  usage = '[level]';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return `Current effort: [bold]${ctx.agent.config.effort || 'default'}[/bold] (temperature ${ctx.agent.config.temperature})\nLevels: ${LEVELS.join(', ')}`;
    }

    const level = ctx.args[0].toLowerCase() as EffortLevel;
    if (!LEVELS.includes(level)) {
      return `[yellow]Invalid effort.[/yellow] Use: ${LEVELS.join(', ')}`;
    }

    ctx.agent.config.effort = level;
    const temp = effortToTemperature(level);
    if (temp !== undefined) {
      ctx.agent.config.temperature = temp;
    }

    return `[green]Effort set to[/green] ${level} (temperature ${ctx.agent.config.temperature}). Takes effect on next model call.`;
  }
}
