/**
 * Pull request links in messages are drawn as a small chip (icon, `owner/repo#12`, title) instead
 * of a long address. Pure: the host may add what it knows about the pull request (its state and
 * title, `ChatHostApi.pullRequestLink`); without that the chip names the pull request from its
 * address alone. The link still opens the same address.
 */
import { PULL_REQUEST_STATE_WORDS, type PullRequestBadgeState } from '@flexcrew/core/services/git/chatPullRequestSummary.js';
import { parsePullRequestUrl, pullRequestName } from '@flexcrew/core/services/git/pullRequestUrls.js';

/** What a host knows about a pull request link. */
export interface PullRequestLinkInfo {
  state: PullRequestBadgeState;
  title: string;
}

export interface PullRequestChipModel {
  href: string;
  /** `owner/repo#12` */
  name: string;
  /** Shown after the name; empty when unknown. */
  title: string;
  /** null: the state is not known (neutral icon). */
  state: PullRequestBadgeState | null;
  /** What a screen reader and the tooltip say. */
  label: string;
}

const MAX_TITLE = 60;

/** The chip for a link, or null when the address is not a pull request (it stays a plain link). */
export function pullRequestChip(href: string | undefined, info: PullRequestLinkInfo | null | undefined): PullRequestChipModel | null {
  if (!href) return null;
  const ref = parsePullRequestUrl(href);
  if (!ref) return null;
  const name = pullRequestName(ref);
  const fullTitle = info?.title.replace(/\s+/g, ' ').trim() ?? '';
  const title = fullTitle.length > MAX_TITLE ? `${fullTitle.slice(0, MAX_TITLE - 1)}…` : fullTitle;
  const state = info?.state ?? null;
  const label = `${state ? `${PULL_REQUEST_STATE_WORDS[state]} pull request` : 'Pull request'} ${name}${fullTitle ? `: ${fullTitle}` : ''}`;
  return { href, name, title, state, label };
}

/** Whether the visible text of a link is just its address (an autolink), so the chip may replace it. */
export function isBareLink(href: string | undefined, text: string): boolean {
  if (!href) return false;
  const shown = text.trim().replace(/\/$/, '');
  return shown === href.replace(/\/$/, '') || shown === href.replace(/^https:\/\//, '').replace(/\/$/, '');
}
