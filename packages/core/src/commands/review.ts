import { spawnSync } from 'child_process';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';

export class ReviewCommand extends Command {
  name = 'review';
  help = 'Review a GitHub pull request (requires gh CLI).';
  usage = '[PR-number]';

  async execute(ctx: CommandContext): Promise<string | void> {
    const pr = ctx.args[0];
    const cwd = ctx.agent.config.projectRoot;

    const ghCheck = spawnSync('gh', ['--version'], { encoding: 'utf-8' });
    if (ghCheck.status !== 0) {
      return '[red]GitHub CLI (gh) not found.[/red] Install: https://cli.github.com/';
    }

    ctx.ui.setProcessing(true, pr ? `Fetching PR #${pr}...` : 'Fetching current PR...');

    try {
      const args = pr ? ['pr', 'diff', pr] : ['pr', 'diff'];
      const diffProc = spawnSync('gh', args, { cwd, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 });

      if (diffProc.status !== 0) {
        return `[red]gh failed:[/red] ${diffProc.stderr?.trim() || 'unknown error'}`;
      }

      const diff = diffProc.stdout?.trim() || '(empty diff)';
      const prompt = `Review this GitHub PR diff. List bugs, security risks, and missing tests. Be concise.\n\n\`\`\`diff\n${diff.slice(0, 30000)}\n\`\`\``;
      const review = await ctx.agent.askSideQuestion(prompt);
      return `[bold]PR Review${pr ? ` #${pr}` : ''}[/bold]\n\n${review}`;
    } catch (e: any) {
      return `[red]Review failed:[/red] ${e.message || e}`;
    } finally {
      ctx.ui.setProcessing(false);
    }
  }
}
