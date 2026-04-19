import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { getGitDiff } from '../utils/gitDiff.js';

export class CodeReviewCommand extends Command {
  name = 'code-review';
  aliases = ['codereview', 'review-code'];
  help = 'Review current git diff for bugs and risks.';
  usage = '[--fix]';

  async execute(ctx: CommandContext): Promise<string | void> {
    const fix = ctx.args.includes('--fix');
    const diff = getGitDiff(ctx.agent.config.projectRoot);

    if (diff === '(no changes)') {
      return '[dim]No changes to review.[/dim]';
    }

    ctx.ui.setProcessing(true, 'Reviewing diff...');

    try {
      const prompt = fix
        ? `Review this diff for bugs, security issues, and missing tests. Then fix any critical issues.\n\n\`\`\`diff\n${diff.slice(0, 30000)}\n\`\`\``
        : `Review this diff for bugs, security issues, and style problems. Be concise. List only real issues.\n\n\`\`\`diff\n${diff.slice(0, 30000)}\n\`\`\``;

      if (fix) {
        await ctx.agent.invoke(prompt);
        const assistant = ctx.agent.getLastAiContent();
        ctx.ui.appendHistory(assistant ? `\n${assistant}\n` : '[dim]Review complete.[/dim]');
        ctx.agent.saveHistory();
        return;
      }

      const review = await ctx.agent.askSideQuestion(prompt);
      return `[bold]Code Review[/bold]\n\n${review}`;
    } catch (e: any) {
      return `[red]Review failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
