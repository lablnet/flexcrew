import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ModelCommand extends Command {
  name = 'model';
  help = 'Show current model or switch.';
  usage = '[new-model-string]';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length > 0) {
      const newModel = ctx.args.join(' ');
      return `[yellow]Model switch requested to ${newModel}.[/yellow] Restart the CLI with --model flag to apply.`;
    }
    return `Current model: [bold]${ctx.agent.modelName}[/bold]`;
  }
}
