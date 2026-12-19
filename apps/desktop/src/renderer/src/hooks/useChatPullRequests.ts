import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { ChatPullRequest } from '@flexcrew/core/services/git/chatPullRequests.js';
import { chatPullRequestBadge } from '../lib/chatPullRequests.js';
import { chatPullRequestsStore, forgetLegacyPullRequestBadges } from '../lib/chatPullRequestsStore.js';

let loaded = false;

/** Load every chat's pull requests once per window and follow the host's changes. */
function useChatPullRequestFeed(): ReadonlyMap<string, ChatPullRequest[]> {
  useEffect(() => {
    const api = window.agentApi;
    if (!api?.chatPullRequestsAll) return;
    if (!loaded) {
      loaded = true;
      try { forgetLegacyPullRequestBadges(window.localStorage); } catch { /* storage may be unavailable */ }
      void api.chatPullRequestsAll().then(record => chatPullRequestsStore.replaceAll(record), () => { loaded = false; });
    }
    return api.onChatPullRequestsChanged(({ sessionName, pullRequests }) => chatPullRequestsStore.set(sessionName, pullRequests));
  }, []);
  return useSyncExternalStore(chatPullRequestsStore.subscribe, chatPullRequestsStore.snapshot);
}

/** Every chat's pull requests, as the host knows them. */
export function useChatPullRequestLists(): ReadonlyMap<string, ChatPullRequest[]> {
  return useChatPullRequestFeed();
}

/** Live sidebar icons: one per chat, with how many pull requests it has. */
export function useChatPullRequests(sessions: SessionMeta[]) {
  const lists = useChatPullRequestFeed();
  return useMemo(() => new Map(sessions.map(session => [session.name, chatPullRequestBadge(lists.get(session.name))])), [sessions, lists]);
}
