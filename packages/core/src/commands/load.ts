import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class LoadCommand extends Command {
  name = 'load';
  aliases = ['attach', 'read'];
  help = 'Load a file into persistent context.';
  usage = '<file-path>';

  async execute(ctx: CommandContext): Promise<string> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /load path/to/file.ext[/yellow]';
    }
    const path = ctx.args[0];
    const content = ctx.agent.workspace.readFile(path);
    if (content.startsWith('[ERROR]')) {
      return content;
    }
    const tokens = ctx.agent.attachFileContent(path, content);
    return `[green]Attached[/green] ${path} (~${tokens} tokens to context)`;
  }
}
