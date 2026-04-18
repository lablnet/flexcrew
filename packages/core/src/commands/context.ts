import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ContextCommand extends Command {
  name = 'context';
  aliases = ['ctx', 'tokens', 'usage'];
  help = 'Show current context window usage, attached files and message count.';

  async execute(ctx: CommandContext): Promise<string> {
    const summary = ctx.agent.getContextSummary();
    const [used, total, pct] = ctx.agent.usage;
    return `[blue]=== Context Window ===[/blue]\n${summary}\n\n[bold]Raw[/bold]: ${used.toLocaleString()} / ${total.toLocaleString()} (${pct.toFixed(1)}%)`;
  }
}