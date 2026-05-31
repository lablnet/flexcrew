import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class SummaryCommand extends Command {
  name = 'summary';
  aliases = ['summarize'];
  help = 'Ask the agent to produce a summary of the project or current context.';

  async execute(ctx: CommandContext): Promise<void> {
    const prompt = 'Please provide a concise technical summary of the current project and attached context.';
    ctx.ui.appendHistory('[dim]Asking for summary...[/dim]');

    ctx.ui.setProcessing(true, 'Generating project summary...');
    try {
      await ctx.agent.invoke(prompt);
    } catch (e: any) {
      ctx.ui.appendHistory(`[red]Summary generation failed:[/red] ${e.message || e}`);
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
