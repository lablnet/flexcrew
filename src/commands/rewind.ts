import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class RewindCommand extends Command {
  name = 'rewind';
  aliases = ['undo'];
  help = 'Restore conversation and files to a checkpoint (before last edit).';
  usage = '[checkpoint-id]';

  async execute(ctx: CommandContext): Promise<string> {
    const sub = ctx.args[0]?.toLowerCase();

    if (sub === 'list') {
      const checkpoints = ctx.agent.listCheckpoints();
      if (checkpoints.length === 0) {
        return '[dim]No checkpoints yet. Checkpoints are saved automatically before file edits.[/dim]';
      }
      const lines = ['[bold]Checkpoints[/bold] (most recent first)'];
      for (const cp of checkpoints.slice(0, 10)) {
        lines.push(`  [yellow]${cp.id}[/yellow] — ${cp.label} (${cp.fileCount} files, ${cp.createdAt})`);
      }
      lines.push('\n[dim]Usage: /rewind — restore latest   /rewind <id> — restore specific[/dim]');
      return lines.join('\n');
    }

    let result: string;
    if (ctx.args.length === 0 || sub === 'latest' || sub === 'last') {
      result = ctx.agent.rewind();
    } else {
      result = ctx.agent.rewind(ctx.args[0]);
    }

    ctx.ui.rebuildHistory?.();
    return `[green]${result}[/green]`;
  }
}