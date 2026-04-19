import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ClearCommand extends Command {
  name = 'clear';
  aliases = ['reset', 'new'];
  help = 'Clear conversation history and attached context (start fresh).';

  async execute(ctx: CommandContext): Promise<string> {
    ctx.agent.reset();
    ctx.agent.context.clearAttached();
    return '[green]Conversation and context cleared.[/green]';
  }
}
