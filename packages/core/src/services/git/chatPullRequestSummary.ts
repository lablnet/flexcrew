/**
 * What the user and the agent read about a chat's pull requests: state words, one-line labels,
 * the chat row's summary and the agent's per-turn note. Pure, no Node imports.
 */
import { CHAT_PR_LIMITS, type ChatPullRequest, type ChatPullRequestState } from './chatPullRequests.js';
import { pullRequestName } from './pullRequestUrls.js';

/** The words for a state, for labels the user reads. */
export const PULL_REQUEST_STATE_WORDS: Record<ChatPullRequestState, string> = {
  open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed', unknown: 'Open',
};

/** One line for a pull request: `Open pull request owner/repo#12: title`. */
export function pullRequestLabel(entry: Pick<ChatPullRequest, 'owner' | 'repo' | 'number' | 'title' | 'state'>): string {
  const title = entry.title ? `: ${entry.title.slice(0, 120)}` : '';
  return `${PULL_REQUEST_STATE_WORDS[entry.state]} pull request ${pullRequestName(entry)}${title}`;
}

export type PullRequestBadgeState = 'open' | 'draft' | 'merged' | 'closed';

export interface ChatPullRequestSummary {
  /** The state the icon shows: the one most worth attention (open, then draft, merged, closed). */
  state: PullRequestBadgeState;
  count: number;
  /** One line per pull request, for a tooltip or a screen reader. */
  label: string;
  items: Array<{ url: string; label: string; state: PullRequestBadgeState; name: string; title: string }>;
}

/** The state an icon shows for a chat's state (`unknown` shows as open). */
export const badgeStateOf = (state: ChatPullRequestState): PullRequestBadgeState => (state === 'unknown' ? 'open' : state);
const ATTENTION: readonly PullRequestBadgeState[] = ['open', 'draft', 'merged', 'closed'];

/** What a chat row shows for its pull requests; null without any. Newest first. */
export function summarizeChatPullRequests(list: readonly ChatPullRequest[]): ChatPullRequestSummary | null {
  if (list.length === 0) return null;
  const items = [...list].reverse().map(entry => ({ url: entry.url, label: pullRequestLabel(entry), state: badgeStateOf(entry.state), name: pullRequestName(entry), title: entry.title }));
  const state = ATTENTION.find(candidate => items.some(item => item.state === candidate)) ?? 'open';
  const label = items.length === 1 ? items[0]!.label : `${items.length} pull requests: ${items.map(item => item.label).join('; ')}`;
  return { state, count: items.length, label: label.slice(0, 1000), items };
}

/**
 * The per-turn note that tells the agent which pull requests the chat has, so "check the review
 * on that pull request" works days later. Titles come from the host and are data, so they are
 * quoted and stripped of line breaks. Empty without any.
 */
export function chatPullRequestsNote(list: readonly ChatPullRequest[]): string {
  if (list.length === 0) return '';
  const lines = [...list].reverse().slice(0, CHAT_PR_LIMITS.inNote).map(entry => {
    const branch = entry.branch ? `, branch ${entry.branch}` : '';
    const title = entry.title ? ` "${entry.title.replace(/["\n\r]/g, ' ')}"` : '';
    return `- ${pullRequestName(entry)}${title}: ${PULL_REQUEST_STATE_WORDS[entry.state].toLowerCase()}${branch} (${entry.url})`;
  });
  return [
    '## Pull requests of this chat',
    'This chat opened or works on these pull requests (newest first). When the user refers to "the pull request" or its review, it is one of these.',
    ...lines,
    'Use `pull_request_feedback` to read a pull request\'s checks, failed logs and review comments. Pushing, merging and closing are the user\'s to decide: ask before you push to one, and never merge.',
  ].join('\n');
}
