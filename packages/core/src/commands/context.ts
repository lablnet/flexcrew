import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { formatContextBreakdown, type ContextBreakdown } from '../context/breakdown.js';
import { CONTEXT_USAGE_CARD, encodeChatCard } from '../services/cards/chatCards.js';
import { formatUsage, type UsageTotals } from '../services/budget/usageBudget.js';

export class ContextCommand extends Command {
  name = 'context';
  aliases = ['ctx', 'tokens', 'usage'];
  help = 'Show context window usage by category (system prompt, tools, skills, files, messages).';

  async execute(ctx: CommandContext): Promise<string> {
    const breakdown: ContextBreakdown = ctx.agent.context.getContextBreakdown();
    // What this chat has used so far (all turns), next to what is in the window right now.
    // A host that tracks the chat (desktop) knows the real total: every model call, helpers
    // included, kept across restarts. Otherwise this agent's own estimate for this run is shown.
    const budget = ctx.agent.budget;
    const usage: UsageTotals | null = ctx.agent.scope?.sessionUsage?.() ?? (budget
      ? { tokens: (budget.inputTokens ?? 0) + (budget.outputTokens ?? 0), usd: budget.spentUsd ?? 0 }
      : null);
    // Hosts that draw cards (desktop) get the numbers; the card lays them out.
    if (ctx.ui?.supportsCards) return encodeChatCard(CONTEXT_USAGE_CARD, usage ? { ...breakdown, usage } : breakdown);

    const summary = ctx.agent.getContextSummary();
    return (
      `[blue]=== Context Window ===[/blue]\n${summary}\n\n` +
      `${formatContextBreakdown(breakdown)}\n\n` +
      `[bold]Used[/bold]: ${breakdown.used.toLocaleString()} | ` +
      `[bold]Total[/bold]: ${breakdown.total.toLocaleString()} | ` +
      `[bold]Remaining[/bold]: ${breakdown.remaining.toLocaleString()} (${breakdown.percent.toFixed(1)}%)` +
      (usage ? `\n[bold]Used by this chat so far[/bold]: ${formatUsage(usage)}` : '')
    );
  }
}
