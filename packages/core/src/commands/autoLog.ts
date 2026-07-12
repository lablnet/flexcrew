import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { autoDecisions, formatAutoDecisions } from '../services/agent/autoClassifier.js';

/** `/auto-log`: what Auto mode decided for each command in this chat, and why. */
export class AutoLogCommand extends Command {
  name = 'auto-log';
  aliases = ['autolog'];
  help = 'Show which commands Auto mode ran without asking, which it asked about, and why.';

  async execute(ctx: CommandContext): Promise<string> {
    return `[bold]Auto mode decisions[/bold]\n\n${formatAutoDecisions(autoDecisions(ctx.agent.sessionName))}`;
  }
}
