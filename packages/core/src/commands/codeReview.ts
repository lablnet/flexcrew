import { spawnSync } from 'child_process';
import { Command } from './base.js';
import { CommandContext } from '../types/commands.js';
import { REVIEW_FINDINGS_CARD, encodeChatCard } from '../services/cards/chatCards.js';
import { sessionChanges } from '../services/review/changes.js';
import { reviewRubric } from '../services/review/rubric.js';
import { extractJson, fixAllFindingsMessage, formatFindings, keepVerified, normalizeFindings, reviewPrompt, verifyPrompt, type ReviewFindings } from '../services/review/findings.js';
import { boundDiff, changesAsDiff } from '../services/review/reviewDiff.js';

/**
 * `/code-review [PR number]`: review the chat's own changes (or a pull request) for correctness
 * bugs. Each finding is checked once more before it is reported, to cut false positives. The
 * result is structured (`Finding`), shown as a card where the host draws cards.
 */
export class CodeReviewCommand extends Command {
  name = 'code-review';
  aliases = ['codereview', 'review-code'];
  help = 'Review this chat\'s changes (or a pull request) for bugs, verify each finding, and list them.';
  usage = '[PR-number] [--fix]';

  async execute(ctx: CommandContext): Promise<string> {
    const fix = ctx.args.includes('--fix');
    const pr = ctx.args.find(arg => arg !== '--fix');
    if (pr !== undefined && !/^\d{1,9}$/.test(pr)) return '[yellow]Usage: /code-review [PR-number] [--fix][/yellow]';

    let diff: string;
    let target: string;
    if (pr) {
      const fetched = spawnSync('gh', ['pr', 'diff', pr], { cwd: ctx.agent.config.projectRoot, encoding: 'utf-8', maxBuffer: 20 * 1024 * 1024 });
      if (fetched.error) return '[red]GitHub CLI (gh) not found.[/red] Install it from https://cli.github.com/ to review a pull request.';
      if (fetched.status !== 0) return `[red]Could not read pull request ${pr}:[/red] ${fetched.stderr?.trim() || 'unknown error'}`;
      diff = boundDiff(fetched.stdout ?? '');
      target = `pull request ${pr}`;
    } else {
      const changes = sessionChanges({ folder: ctx.agent.workspace.root, snapshots: () => ctx.agent.editSnapshots.all() });
      if (changes.files.length === 0) return `Nothing to review: no files have changed since ${changes.base}.`;
      diff = changesAsDiff(changes);
      target = 'the changes in this chat';
    }
    if (!diff.trim()) return 'Nothing to review: the diff is empty.';

    ctx.ui?.setProcessing?.(true, 'Reviewing the changes...');
    try {
      const found = normalizeFindings(extractJson(await ctx.agent.askSideQuestion(reviewPrompt(diff, reviewRubric(ctx.agent)))));
      let findings = found;
      if (found.length > 0) {
        ctx.ui?.setProcessing?.(true, `Checking ${found.length} finding${found.length === 1 ? '' : 's'}...`);
        // Renumber after dropping refuted findings so ids stay F1..Fn.
        findings = normalizeFindings(keepVerified(found, await ctx.agent.askSideQuestion(verifyPrompt(diff, found))));
      }
      const review: ReviewFindings = { target, findings };
      const report = ctx.ui?.supportsCards ? encodeChatCard(REVIEW_FINDINGS_CARD, review) : formatFindings(review);
      // `--fix` (the terminal app): show the findings, then let the agent fix them as a normal turn.
      if (fix && findings.length > 0 && !pr) {
        ctx.ui?.appendHistory?.(report);
        await ctx.agent.invoke(fixAllFindingsMessage(findings));
        ctx.agent.saveHistory();
        return '';
      }
      return report;
    } catch (error) {
      return `[red]The review failed:[/red] ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      ctx.ui?.setProcessing?.(false);
    }
  }
}
