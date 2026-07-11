import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { formatContextBreakdown, type ContextBreakdown } from '../context/breakdown.js';
import { CONTEXT_USAGE_CARD, encodeChatCard } from '../services/cards/chatCards.js';

export class ContextCommand extends Command {
  name = 'context';
  aliases = ['ctx', 'tokens', 'usage'];
  help = 'Show context window usage by category (system prompt, tools, skills, files, messages).';

  async execute(ctx: CommandContext): Promise<string> {
    const breakdown: ContextBreakdown = ctx.agent.context.getContextBreakdown();
    // Hosts that draw cards (desktop) get the numbers; the card lays them out.
    if (ctx.ui?.supportsCards) return encodeChatCard(CONTEXT_USAGE_CARD, breakdown);

    const summary = ctx.agent.getContextSummary();
    return (
      `[blue]=== Context Window ===[/blue]\n${summary}\n\n` +
      `${formatContextBreakdown(breakdown)}\n\n` +
      `[bold]Used[/bold]: ${breakdown.used.toLocaleString()} | ` +
      `[bold]Total[/bold]: ${breakdown.total.toLocaleString()} | ` +
      `[bold]Remaining[/bold]: ${breakdown.remaining.toLocaleString()} (${breakdown.percent.toFixed(1)}%)`
    );
  }
}
