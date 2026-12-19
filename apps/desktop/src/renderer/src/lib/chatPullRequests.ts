/**
 * What the renderer shows of a chat's pull requests (`main/git/chatPullRequestsHost.ts` keeps
 * them): the row badge, the row menu, the bar's other pull requests and the chip lookup. Pure
 * rules; the in-memory list is `chatPullRequestsStore.ts`.
 */
import type { SessionPullRequestBadge } from '@flexcrew/ui';
import type { ChatPullRequest } from '@flexcrew/core/services/git/chatPullRequests.js';
import { badgeStateOf, summarizeChatPullRequests, type PullRequestBadgeState } from '@flexcrew/core/services/git/chatPullRequestSummary.js';
import { parsePullRequestUrl } from '@flexcrew/core/services/git/pullRequestUrls.js';
import type { PullRequestLinkInfo } from '@flexcrew/ui';

/** What the chat row shows: the icon of the state most worth attention, how many, and each one's name. */
export function chatPullRequestBadge(list: readonly ChatPullRequest[] | undefined): SessionPullRequestBadge | undefined {
  const summary = list ? summarizeChatPullRequests(list) : null;
  return summary ? { state: summary.state, label: summary.label, count: summary.count } : undefined;
}

/** Row-menu entries: at most this many pull requests are listed (the newest). */
export const MENU_PULL_REQUESTS = 6;

/** The newest pull requests of a chat, for its row menu: what to call each and where it goes. */
export function pullRequestMenuEntries(list: readonly ChatPullRequest[] | undefined): Array<{ url: string; label: string }> {
  const summary = list ? summarizeChatPullRequests(list) : null;
  if (!summary) return [];
  return summary.items.slice(0, MENU_PULL_REQUESTS).map(item => {
    const title = item.title.length > 48 ? `${item.title.slice(0, 47)}…` : item.title;
    return { url: item.url, label: `Open ${item.name}${title ? ` · ${title}` : ''}` };
  });
}

/**
 * The bar shows the branch's own pull request first; the chat's other ones (earlier branches,
 * linked ones) follow as small links, newest first.
 */
export function otherChatPullRequests(list: readonly ChatPullRequest[] | undefined, current: string | undefined): Array<{ url: string; name: string; title: string; state: PullRequestBadgeState }> {
  const summary = list ? summarizeChatPullRequests(list) : null;
  if (!summary) return [];
  return summary.items.filter(item => item.url !== current).map(({ url, name, title, state }) => ({ url, name, title, state }));
}

/**
 * What the chat list knows about a pull request address, for the chips in messages: the same
 * pull request may be linked to several chats; any of them answers (they read the same host).
 */
export function pullRequestLinkLookup(lists: ReadonlyMap<string, readonly ChatPullRequest[]>): (href: string) => PullRequestLinkInfo | null {
  const byUrl = new Map<string, PullRequestLinkInfo>();
  for (const list of lists.values()) {
    for (const entry of list) byUrl.set(entry.url, { state: badgeStateOf(entry.state), title: entry.title });
  }
  return href => {
    const ref = parsePullRequestUrl(href);
    return ref ? byUrl.get(ref.url) ?? null : null;
  };
}
