import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class CompactCommand extends Command {
  name = 'compact';
  aliases = ['compress'];
  help = 'Summarize older messages to free context window space.';
  usage = '[focus]';

  async execute(ctx: CommandContext): Promise<string> {
    const focus = ctx.args.join(' ').trim();
    const result = ctx.agent.compactHistory();
    const summary = ctx.agent.getContextSummary();
    const focusNote = focus ? `\n[dim]Focus hint: ${focus}[/dim]` : '';
    return `[green]${result}[/green]\n\n${summary}${focusNote}`;
  }
}