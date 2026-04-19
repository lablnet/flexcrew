import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class FilesCommand extends Command {
  name = 'files';
  aliases = ['ls', 'list', 'tree'];
  help = 'List project files or show tree.';
  usage = '[tree|list] [depth]';

  async execute(ctx: CommandContext): Promise<string | void> {
    const ws = ctx.agent.workspace;
    const args = ctx.args;

    if (args.length > 0 && args[0] === 'tree') {
      const depth = args.length > 1 ? parseInt(args[1], 10) : 2;
      return ws.tree(depth);
    }

    const files = ws.listFiles();
    ctx.ui.appendHistory(`[dim]${files.length} files[/dim]`);
    const shown = files.slice(0, 50);
    for (const f of shown) {
      ctx.ui.appendHistory(f);
    }
    if (files.length > 50) {
      ctx.ui.appendHistory(`... and ${files.length - 50} more`);
    }
  }
}
