import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getGitDiff } from '../utils/gitDiff.js';

export class DiffCommand extends Command {
  name = 'diff';
  help = 'Show git diff of uncommitted changes.';
  usage = '[staged]';

  async execute(ctx: CommandContext): Promise<string> {
    const staged = ctx.args[0]?.toLowerCase() === 'staged';
    const diff = getGitDiff(ctx.agent.config.projectRoot, staged);
    const header = staged ? '[bold]Staged diff[/bold]' : '[bold]Working tree diff[/bold]';
    const body = diff.length > 12000 ? diff.slice(0, 12000) + '\n... [truncated]' : diff;
    return `${header}\n\n\`\`\`diff\n${body}\n\`\`\``;
  }
}
