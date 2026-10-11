import type { SessionPullRequestBadge } from '@flexcrew/ui';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { createKeyedStore } from './persistedByKey.js';
import { dispatchAppCommand } from './appCommands.js';

/** The sidebar retains the last known PR state for each chat, without querying every repository. */
export function chatPullRequestBadge(view: PullRequestView): SessionPullRequestBadge | null {
  const pr = view.pullRequest;
  if (!pr) return null;
  const state = pr.state === 'open' && pr.draft ? 'draft' : pr.state;
  const names = { open: 'Open', draft: 'Draft', merged: 'Merged', closed: 'Closed' };
  return { state, label: `${names[state]} pull request #${pr.number}: ${pr.title.slice(0, 120)}` };
}

export function parseChatPullRequest(raw: string): SessionPullRequestBadge | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('state' in value) || !('label' in value)) return null;
    const { state, label } = value;
    if (state !== 'open' && state !== 'draft' && state !== 'merged' && state !== 'closed') return null;
    if (typeof label !== 'string' || !label || label.length > 240) return null;
    return { state, label };
  } catch { return null; }
}

const badges = createKeyedStore<SessionPullRequestBadge>({
  prefix: 'flexcrew.chatPullRequest.v1.', parse: parseChatPullRequest, serialize: value => JSON.stringify(value),
});

/** Called only for a successful, current response; a temporary network error keeps the known icon. */
export function rememberChatPullRequest(sessionName: string | undefined, view: PullRequestView): void {
  if (!sessionName || (!view.pullRequest && view.mode === 'browser')) return;
  const next = chatPullRequestBadge(view);
  const previous = badges.read(sessionName);
  if (previous?.state === next?.state && previous?.label === next?.label) return;
  badges.write(sessionName, next);
  dispatchAppCommand({ type: 'chat-pull-request-changed', sessionName });
}

export const readChatPullRequest = badges.read;
export const forgetChatPullRequest = badges.forget;
export const pruneChatPullRequests = badges.prune;
