import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ContextCommand extends Command {
  name = 'context';
  aliases = ['ctx', 'tokens', 'usage'];
  help = 'Show current context window usage, attached files and message count.';

  async execute(ctx: CommandContext): Promise<string> {
    const summary = ctx.agent.getContextSummary();
    const usage = ctx.agent.context.getContextUsage();
    return (
      `[blue]=== Context Window ===[/blue]\n${summary}\n\n` +
      `[bold]Used[/bold]: ${usage.used.toLocaleString()} | ` +
      `[bold]Total[/bold]: ${usage.total.toLocaleString()} | ` +
      `[bold]Remaining[/bold]: ${usage.remaining.toLocaleString()} (${usage.percent.toFixed(1)}%)`
    );
  }
}
