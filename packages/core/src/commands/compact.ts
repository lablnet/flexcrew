import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { formatCompactResult, runCompact } from '../agent/lifecycle/compact.js';

export class CompactCommand extends Command {
  name = 'compact';
  aliases = ['compress'];
  help = 'Summarize older messages to free context window space.';
  usage = '[focus]';

  async execute(ctx: CommandContext): Promise<string> {
    const focus = ctx.args.join(' ').trim();
    const result = formatCompactResult(await runCompact(ctx.agent, focus));
    ctx.agent.saveHistory();
    return result;
  }
}
