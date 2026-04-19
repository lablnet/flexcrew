import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class DetachCommand extends Command {
  name = 'detach';
  help = 'Remove a file from persistent context.';
  usage = '<file-path>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /detach path/to/file[/yellow]';
    }
    const path = ctx.args[0];
    if (ctx.agent.context.detachFile(path)) {
      return `[green]Detached[/green] ${path}`;
    }
    return 'File was not attached.';
  }
}
