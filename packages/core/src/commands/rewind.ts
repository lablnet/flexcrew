import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class RewindCommand extends Command {
  name = 'rewind';
  aliases = ['undo'];
  help = 'Restore conversation (LangGraph checkpoint) and files to a prior state.';
  usage = '[checkpoint-id|list]';

  async execute(ctx: CommandContext): Promise<string> {
    const sub = ctx.args[0]?.toLowerCase();

    if (sub === 'list') {
      const checkpoints = await ctx.agent.listCheckpoints();
      if (checkpoints.length === 0) {
        return '[dim]No checkpoints yet. LangGraph saves steps automatically; file snapshots are taken before edits.[/dim]';
      }
      const lines = ['[bold]Checkpoints[/bold] (most recent first)'];
      for (const cp of checkpoints.slice(0, 10)) {
        lines.push(`  [yellow]${cp.id}[/yellow] — ${cp.label} (${cp.fileCount} files, ${cp.createdAt})`);
      }
      lines.push('\n[dim]Usage: /rewind — restore previous step   /rewind <id> — restore specific[/dim]');
      return lines.join('\n');
    }

    let result: string;
    if (ctx.args.length === 0 || sub === 'latest' || sub === 'last') {
      result = await ctx.agent.rewind();
    } else {
      result = await ctx.agent.rewind(ctx.args[0]);
    }

    ctx.ui.rebuildHistory?.();
    return `[green]${result}[/green]`;
  }
}
