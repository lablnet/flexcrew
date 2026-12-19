/**
 * The pull requests a chat has opened or works on. A chat can have several (one per branch, or a
 * fix in another branch), so this keeps a small list per chat instead of only looking at the
 * branch the chat's folder is on.
 *
 * The model only: the shape kept per chat, checking and merging entries. Addresses are
 * `pullRequestUrls.ts`, what counts as opening one is `pullRequestDetection.ts`, what is shown is
 * `chatPullRequestSummary.ts`, storage is `chatPullRequestStore.ts`. No Node imports, because the
 * renderer uses the same rules.
 *
 * Invariants:
 *  - Entries are re-read from their address (`parsePullRequestUrl`), so host, owner, repository
 *    and number always agree with it.
 *  - Nothing here pushes, merges or changes a pull request.
 */
import { parsePullRequestUrl, type PullRequestRef } from './pullRequestUrls.js';
import type { PullRequest } from './pullRequests.js';

export const CHAT_PR_LIMITS = {
  /** Pull requests kept for one chat (the newest stay). */
  perChat: 20,
  /** Chats with pull requests kept in the store. */
  chats: 2000,
  titleChars: 250,
  branchChars: 250,
  nameChars: 255,
  /** Pull requests named in the agent's per-turn note. */
  inNote: 10,
} as const;

export type ChatPullRequestState = 'open' | 'draft' | 'merged' | 'closed' | 'unknown';

/**
 * How a pull request came to the chat: `created` with the pull request bar, `detected` in the
 * output of a command or tool the chat ran, `branch` as the pull request of the chat's branch,
 * `linked` by the user.
 */
export type ChatPullRequestSource = 'created' | 'detected' | 'branch' | 'linked';

const SOURCES: readonly ChatPullRequestSource[] = ['created', 'detected', 'branch', 'linked'];
const STATES: readonly ChatPullRequestState[] = ['open', 'draft', 'merged', 'closed', 'unknown'];

export interface ChatPullRequest extends PullRequestRef {
  title: string;
  state: ChatPullRequestState;
  /** The branch it was opened from, when known. */
  branch?: string;
  source: ChatPullRequestSource;
  /** When it was linked to the chat (ISO time). */
  linkedAt: string;
  /** When its state was last read from the host (ISO time). */
  checkedAt?: string;
}

/** The chat's state word for what the host says about a pull request. */
export function chatStateOf(pr: Pick<PullRequest, 'state' | 'draft'>): ChatPullRequestState {
  if (pr.state === 'open') return pr.draft ? 'draft' : 'open';
  return pr.state;
}

const clip = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max);

/** A new entry for a pull request the host described. Null when its address cannot be read. */
export function chatPullRequestFrom(pr: PullRequest, source: ChatPullRequestSource, now: string): ChatPullRequest | null {
  const ref = parsePullRequestUrl(pr.url);
  if (!ref || ref.number !== pr.number) return null;
  return { ...ref, title: clip(pr.title, CHAT_PR_LIMITS.titleChars), state: chatStateOf(pr), ...(pr.head ? { branch: clip(pr.head, CHAT_PR_LIMITS.branchChars) } : {}), source, linkedAt: now, checkedAt: now };
}

/** A new entry for a link whose state is not read yet. */
export function chatPullRequestFromRef(ref: PullRequestRef, source: ChatPullRequestSource, now: string): ChatPullRequest {
  return { ...ref, title: '', state: 'unknown', source, linkedAt: now };
}

/** The entry with what the host says now; where it was linked from and when stay. */
export function withHostStatus(entry: ChatPullRequest, pr: PullRequest, now: string): ChatPullRequest {
  return { ...entry, title: clip(pr.title, CHAT_PR_LIMITS.titleChars) || entry.title, state: chatStateOf(pr), ...(pr.head ? { branch: clip(pr.head, CHAT_PR_LIMITS.branchChars) } : {}), checkedAt: now };
}

/** Whether the host can still change it (closed and merged pull requests are not looked at again). */
export function isActivePullRequest(entry: Pick<ChatPullRequest, 'state'>): boolean {
  return entry.state === 'open' || entry.state === 'draft' || entry.state === 'unknown';
}

const isTime = (value: unknown): value is string => typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));

/**
 * Check one stored or received entry; null when anything is off. The address is read again, so
 * host, owner, repository and number always agree with it.
 */
export function normalizeChatPullRequest(value: unknown): ChatPullRequest | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const ref = typeof raw.url === 'string' ? parsePullRequestUrl(raw.url) : null;
  if (!ref) return null;
  const state = STATES.includes(raw.state as ChatPullRequestState) ? raw.state as ChatPullRequestState : 'unknown';
  const source = SOURCES.includes(raw.source as ChatPullRequestSource) ? raw.source as ChatPullRequestSource : 'linked';
  if (!isTime(raw.linkedAt)) return null;
  return {
    ...ref,
    title: typeof raw.title === 'string' ? clip(raw.title, CHAT_PR_LIMITS.titleChars) : '',
    state,
    ...(typeof raw.branch === 'string' && raw.branch.trim() ? { branch: clip(raw.branch, CHAT_PR_LIMITS.branchChars) } : {}),
    source,
    linkedAt: raw.linkedAt,
    ...(isTime(raw.checkedAt) ? { checkedAt: raw.checkedAt } : {}),
  };
}

/**
 * Add or refresh one pull request in a chat's list. The same address is kept once (its first
 * link time and source stay, the newer details win); the list keeps the newest `perChat`.
 */
export function mergeChatPullRequest(list: readonly ChatPullRequest[], entry: ChatPullRequest): ChatPullRequest[] {
  const existing = list.find(item => item.url === entry.url);
  const merged: ChatPullRequest = existing
    ? {
      ...existing,
      title: entry.title || existing.title,
      state: entry.state === 'unknown' ? existing.state : entry.state,
      ...(entry.branch ?? existing.branch ? { branch: entry.branch ?? existing.branch } : {}),
      // A user's own link or creation says more than a guess from output.
      source: existing.source === 'detected' || existing.source === 'branch' ? entry.source : existing.source,
      ...(entry.checkedAt ?? existing.checkedAt ? { checkedAt: entry.checkedAt ?? existing.checkedAt } : {}),
    }
    : entry;
  const rest = list.filter(item => item.url !== entry.url);
  return [...rest, merged].sort((a, b) => a.linkedAt.localeCompare(b.linkedAt)).slice(-CHAT_PR_LIMITS.perChat);
}
