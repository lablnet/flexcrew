import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class BtwCommand extends Command {
  name = 'btw';
  help = 'Ask a quick side question without affecting conversation history.';
  usage = '<question>';

  async execute(ctx: CommandContext): Promise<string | void> {
    if (ctx.args.length === 0) {
      return '[yellow]Usage: /btw <question>[/yellow]';
    }

    const question = ctx.args.join(' ');
    ctx.ui.setProcessing(true, 'Quick answer...');

    try {
      const answer = await ctx.agent.askSideQuestion(question);
      return `[dim]btw[/dim] ${question}\n\n${answer}`;
    } catch (e: any) {
      return `[red]btw failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
