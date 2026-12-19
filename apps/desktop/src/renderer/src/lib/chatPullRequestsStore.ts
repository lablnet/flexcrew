/**
 * Every chat's pull requests as the host knows them: read once, then kept current by
 * `chat-list:pull-requests` events. One small in-memory store; nothing is saved in the renderer.
 */
import type { ChatPullRequest } from '@flexcrew/core/services/git/chatPullRequests.js';

type Listener = () => void;

/** Every chat's list, shared by the chat list and the pull request bar. */
export function createChatPullRequestsStore() {
  let lists = new Map<string, ChatPullRequest[]>();
  const listeners = new Set<Listener>();
  const notify = () => { for (const listener of listeners) listener(); };
  return {
    get: (sessionName: string): ChatPullRequest[] | undefined => lists.get(sessionName),
    /** The host's whole record (first load). */
    replaceAll(record: Record<string, ChatPullRequest[]>): void {
      lists = new Map(Object.entries(record).filter(([, list]) => Array.isArray(list) && list.length > 0));
      notify();
    },
    /** One chat's list changed. */
    set(sessionName: string, list: ChatPullRequest[]): void {
      const next = new Map(lists);
      if (list.length > 0) next.set(sessionName, list); else next.delete(sessionName);
      lists = next;
      notify();
    },
    forget(sessionName: string): void {
      if (!lists.has(sessionName)) return;
      const next = new Map(lists);
      next.delete(sessionName);
      lists = next;
      notify();
    },
    /** Changes with every update, for `useSyncExternalStore`. */
    snapshot: () => lists,
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** The one store of the window. */
export const chatPullRequestsStore = createChatPullRequestsStore();

/** Earlier versions kept one icon per chat in localStorage; the host keeps the list now. */
const LEGACY_PREFIX = 'flexcrew.chatPullRequest.v1.';

export function forgetLegacyPullRequestBadges(storage: Pick<Storage, 'length' | 'key' | 'removeItem'> | undefined): void {
  if (!storage) return;
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (key?.startsWith(LEGACY_PREFIX)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}

/** A deleted chat. */
export function forgetChatPullRequest(sessionName: string): void {
  chatPullRequestsStore.forget(sessionName);
}
