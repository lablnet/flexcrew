/**
 * `pull_request_feedback`: the checks, failed logs and review comments of one of the chat's pull
 * requests, so "check the review on yesterday's pull request" works without finding it again.
 * Read only, primary Code and Cowork agents only (`builder.ts`). Everything from the host is
 * fenced as untrusted data.
 */
import { z } from 'zod';
import { CoreTool } from '../base.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { owningSessionName } from '../../utils/sessionNames.js';
import { getChatPullRequestsPort } from '../../services/git/chatPullRequestsPort.js';
import { chatStateOf, isActivePullRequest, type ChatPullRequest } from '../../services/git/chatPullRequests.js';
import { PULL_REQUEST_STATE_WORDS } from '../../services/git/chatPullRequestSummary.js';
import { parsePullRequestUrl, pullRequestName } from '../../services/git/pullRequestUrls.js';
import { PR_LIMITS, summarizeChecks } from '../../services/git/pullRequests.js';
import type { PullRequestFeedback } from '../../services/git/pullRequestService.js';
import { truncateText, untrustedPageContent } from '../../services/agent/untrustedContent.js';
import { PULL_REQUEST_FEEDBACK_ARGUMENT, PULL_REQUEST_FEEDBACK_TOOL_DESCRIPTION } from '../../prompts/tools/pullRequests/pullRequestFeedback.js';

export const PULL_REQUEST_FEEDBACK_TOOL_NAME = 'pull_request_feedback';

const schema = z.object({
  pull_request: z.string().max(500).optional().describe(PULL_REQUEST_FEEDBACK_ARGUMENT),
});

/**
 * Which of the chat's pull requests is meant. A number must name exactly one (two repositories may
 * share it); nothing given means the newest open one, else the newest.
 */
export function choosePullRequest(list: readonly ChatPullRequest[], wanted: string | undefined): ChatPullRequest | string {
  if (list.length === 0) return 'This chat has no pull requests yet. One is linked when the chat opens it, when the pull request bar shows the branch\'s pull request, or when the user links one.';
  const text = wanted?.trim() ?? '';
  if (!text) return [...list].reverse().find(isActivePullRequest) ?? list[list.length - 1]!;
  const ref = parsePullRequestUrl(text);
  if (ref) return list.find(entry => entry.url === ref.url) ?? `${text} is not one of this chat's pull requests.`;
  const number = /^#?([1-9][0-9]{0,8})$/.exec(text)?.[1];
  if (!number) return 'Name the pull request by its number, #number or its address.';
  const matches = list.filter(entry => entry.number === Number(number));
  if (matches.length === 1) return matches[0]!;
  return matches.length === 0 ? `This chat has no pull request #${number}.` : `More than one of this chat's pull requests is #${number}; pass its address.`;
}

/** The tool's answer: facts first, then everything the host returned, fenced. */
export function feedbackText(entry: ChatPullRequest, feedback: PullRequestFeedback): string {
  const pr = feedback.pullRequest;
  const count = (state: string) => feedback.checks.filter(check => check.state === state).length;
  const lines = [
    `Pull request ${pullRequestName(entry)} (${entry.url}): ${PULL_REQUEST_STATE_WORDS[chatStateOf(pr)].toLowerCase()}, ${pr.head || 'unknown branch'} into ${pr.base || 'unknown branch'}.`,
    feedback.checks.length
      ? `Checks: ${summarizeChecks(feedback.checks).text} (${count('passing')} passing, ${count('failing')} failing, ${count('pending')} pending, ${count('skipped')} skipped).`
      : 'Checks: none reported.',
    `Review comments: ${feedback.comments.length}.`,
  ];
  if (feedback.unavailable.length) lines.push(`This host does not report: ${feedback.unavailable.join(', ')}.`);
  const parts = [lines.join('\n'), untrustedPageContent('Title', pr.title)];
  if (feedback.checks.length) {
    parts.push(untrustedPageContent('Checks', feedback.checks.slice(0, PR_LIMITS.checks).map(check => `- ${check.name}: ${check.state}${check.url ? ` (${check.url})` : ''}`).join('\n')));
  }
  for (const { check, log } of feedback.failing) {
    if (log.trim()) parts.push(untrustedPageContent(`End of the log of the failing check "${check.name}"`, truncateText(log, PR_LIMITS.logChars)));
  }
  if (feedback.comments.length) {
    const comments = feedback.comments.slice(0, PR_LIMITS.comments).map(comment => {
      const where = comment.file ? ` on ${comment.file}${comment.line ? `:${comment.line}` : ''}` : '';
      const who = `${comment.author}${comment.fromCollaborator ? '' : ' (not a collaborator)'}`;
      return `- ${who}${where}: ${truncateText(comment.body, PR_LIMITS.commentChars)}`;
    });
    parts.push(untrustedPageContent('Review comments', comments.join('\n')));
  }
  return parts.join('\n\n');
}

export class PullRequestFeedbackTool extends CoreTool<typeof schema> {
  name = PULL_REQUEST_FEEDBACK_TOOL_NAME;
  description = PULL_REQUEST_FEEDBACK_TOOL_DESCRIPTION;
  schema = schema;

  async _call({ pull_request }: z.infer<typeof schema>): Promise<string> {
    const parent = getParentAgentContext();
    if (!parent || parent.agent.config.isSubagent) return '[DENIED] Only the chat\'s own agent can read its pull requests.';
    const port = getChatPullRequestsPort();
    if (!port) return '[ERROR] Pull requests are not tracked in this app.';
    const chat = owningSessionName(parent.agent);
    const chosen = choosePullRequest(port.list(chat), pull_request);
    if (typeof chosen === 'string') return `[ERROR] ${chosen}`;
    try {
      return feedbackText(chosen, await port.feedback(chat, chosen.url));
    } catch (error) {
      return `[ERROR] The feedback of ${pullRequestName(chosen)} could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
}

export const pullRequestFeedbackTool = new PullRequestFeedbackTool();
