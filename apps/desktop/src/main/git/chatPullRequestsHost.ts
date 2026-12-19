/**
 * The pull requests each chat opened or works on (several per chat), for the chat list, the pull
 * request bar and the agent. Rules are core `services/git/chatPullRequests.ts`; this decides when
 * a pull request is linked, reads its state from the host now and then, and answers the agent's
 * `pull_request_feedback` through the core port. Dependencies are injected so it is tested without
 * Electron.
 *
 * Invariants:
 *  - Only pull requests of the chat's own repository are ever linked (the chat's "origin" remote).
 *  - Nothing here pushes, comments, merges or closes; it only reads.
 *  - A failed read keeps what was known; it never marks a pull request closed.
 */
import {
  chatPullRequestFrom, chatPullRequestFromRef, isActivePullRequest, withHostStatus,
  type ChatPullRequest, type ChatPullRequestSource,
} from '@flexcrew/core/services/git/chatPullRequests.js';
import { pullRequestsCreatedBy } from '@flexcrew/core/services/git/pullRequestDetection.js';
import { isSameRepository, parsePullRequestUrl } from '@flexcrew/core/services/git/pullRequestUrls.js';
import { originRemote, pullRequestByNumber, pullRequestFeedback, type PullRequestDeps, type PullRequestFeedback, type PullRequestStatus } from '@flexcrew/core/services/git/pullRequestService.js';
import type { GitRemote } from '@flexcrew/core/services/git/gitHost.js';
import type { PullRequest } from '@flexcrew/core/services/git/pullRequests.js';

/** Where a chat's repository is: its folder (its worktree when it has one) and how Git and the host's CLI are reached there. */
export interface ChatRepository {
  folder: string;
  git: PullRequestDeps;
}

/** The part of `ChatPullRequestStore` this needs. */
export interface ChatPullRequestStorePort {
  list(sessionName: string): ChatPullRequest[];
  all(): Record<string, ChatPullRequest[]>;
  link(sessionName: string, entry: ChatPullRequest): boolean;
  unlink(sessionName: string, url: string): boolean;
  remove(sessionName: string): void;
}

export interface ChatPullRequestsHostDeps {
  store: ChatPullRequestStorePort;
  /** Where a chat works; null when it is not known (a chat that never had a folder). */
  repositoryOf(sessionName: string): ChatRepository | null;
  /** The chat whose pull requests are worth reading most often (the open one), or null. */
  openChat(): string | null;
  /** Tell the window a chat's list changed. */
  changed(sessionName: string): void;
  openExternal(url: string): void;
  now?(): Date;
}

export const CHAT_PR_POLL = {
  /** Other chats' open pull requests are read every this many polls (one poll a minute: ten minutes). */
  othersEvery: 10,
  /** Other chats looked at per poll, so a long list never floods the host. */
  chatsPerPoll: 5,
  /** How long a repository's "origin" is trusted before it is read again. */
  remoteTtlMs: 5 * 60_000,
} as const;

export function createChatPullRequestsHost(deps: ChatPullRequestsHostDeps) {
  const now = () => (deps.now?.() ?? new Date()).toISOString();
  const remotes = new Map<string, { remote: GitRemote; at: number }>();
  let polls = 0;
  let polling = false;
  // Rotates through other chats so each gets its turn.
  let othersOffset = 0;

  /** The chat's "origin" remote, cached for a few minutes per folder. */
  async function remoteOf(repository: ChatRepository): Promise<GitRemote> {
    const cached = remotes.get(repository.folder);
    const at = (deps.now?.() ?? new Date()).getTime();
    if (cached && at - cached.at < CHAT_PR_POLL.remoteTtlMs) return cached.remote;
    const remote = await originRemote(repository.folder, repository.git);
    remotes.set(repository.folder, { remote, at });
    return remote;
  }

  function link(sessionName: string, entry: ChatPullRequest): void {
    if (deps.store.link(sessionName, entry)) deps.changed(sessionName);
  }

  /**
   * The host's answer for an entry, or null when the host does not know it, the folder now belongs
   * to another repository, or the host cannot be asked (offline, signed out, rate limited).
   */
  async function readFromHost(repository: ChatRepository, entry: ChatPullRequest): Promise<PullRequest | null> {
    try {
      const { remote, pullRequest } = await pullRequestByNumber(repository.folder, entry.number, repository.git);
      return pullRequest && isSameRepository(entry, remote) && pullRequest.number === entry.number ? pullRequest : null;
    } catch {
      return null;
    }
  }

  /** Read one entry's state from the host; what was known stays when the host cannot be asked. */
  async function refreshEntry(sessionName: string, repository: ChatRepository, entry: ChatPullRequest): Promise<void> {
    const pullRequest = await readFromHost(repository, entry);
    if (pullRequest) link(sessionName, withHostStatus(entry, pullRequest, now()));
  }

  /** Read the state of a chat's pull requests that can still change. */
  async function refreshChat(sessionName: string): Promise<void> {
    const repository = deps.repositoryOf(sessionName);
    if (!repository) return;
    for (const entry of deps.store.list(sessionName).filter(isActivePullRequest)) await refreshEntry(sessionName, repository, entry);
  }

  /** A pull request the host described (the bar's create, or the branch's own); linked when it is the chat's repository. */
  function rememberFromHost(sessionName: string, pullRequest: PullRequest, source: ChatPullRequestSource, remote?: Pick<GitRemote, 'host' | 'owner' | 'repo'>): void {
    const entry = chatPullRequestFrom(pullRequest, source, now());
    if (!entry || (remote && !isSameRepository(entry, remote))) return;
    link(sessionName, entry);
  }

  return {
    /** A chat's pull requests, oldest link first. */
    list: (sessionName: string): ChatPullRequest[] => deps.store.list(sessionName),

    /** Every chat's pull requests, for the chat list. */
    all: (): Record<string, ChatPullRequest[]> => deps.store.all(),

    /** The pull request bar read the branch's status: its pull request belongs to the chat. */
    rememberBranchStatus(sessionName: string, status: Pick<PullRequestStatus, 'pullRequest' | 'host'>): void {
      if (!status.pullRequest) return;
      rememberFromHost(sessionName, status.pullRequest, 'branch');
    },

    /** The user created a pull request with the bar. */
    rememberCreated(sessionName: string, pullRequest: PullRequest): void {
      rememberFromHost(sessionName, pullRequest, 'created');
    },

    /**
     * A tool call of the chat finished: a command that opened a pull request (or pushed to one) or a
     * connector tool that created one links what it printed, when it is the chat's repository.
     * Never throws; the turn must not notice.
     */
    async noteToolResult(call: { sessionName: string; toolName: string; input: unknown; output: string }): Promise<void> {
      try {
        // Cheap test first: no address in the output, nothing to do.
        if (!call.output.includes('https://')) return;
        const repository = deps.repositoryOf(call.sessionName);
        if (!repository) return;
        const refs = pullRequestsCreatedBy(call, await remoteOf(repository));
        for (const ref of refs) {
          // Text in a tool's output is untrusted: an address is linked only once the host confirms
          // that pull request exists, so a made-up number never reaches the list.
          const known = deps.store.list(call.sessionName).find(entry => entry.url === ref.url);
          await refreshEntry(call.sessionName, repository, known ?? chatPullRequestFromRef(ref, 'detected', now()));
        }
      } catch {
        // Not a repository, no origin: nothing to link.
      }
    },

    /**
     * The user links a pull request by its address or number. It must be a pull request of the
     * chat's repository that the host knows. Throws with words for the user otherwise.
     */
    async linkByUser(sessionName: string, raw: unknown): Promise<ChatPullRequest[]> {
      if (typeof raw !== 'string' || !raw.trim() || raw.length > 600) throw new Error('Paste the address of a pull request, or its number.');
      const repository = deps.repositoryOf(sessionName);
      if (!repository) throw new Error('This chat has no project folder, so it has no pull requests.');
      const remote = await remoteOf(repository);
      const text = raw.trim();
      const ref = parsePullRequestUrl(text);
      const number = ref?.number ?? Number(/^#?([1-9][0-9]{0,8})$/.exec(text)?.[1] ?? NaN);
      if (!Number.isSafeInteger(number)) throw new Error('Paste the address of a pull request, or its number.');
      if (ref && !isSameRepository(ref, remote)) throw new Error(`That pull request is not in this chat's repository (${remote.owner}/${remote.repo}).`);
      const { pullRequest } = await pullRequestByNumber(repository.folder, number, repository.git);
      if (!pullRequest) throw new Error(`There is no pull request #${number} in ${remote.owner}/${remote.repo}.`);
      const entry = chatPullRequestFrom(pullRequest, 'linked', now());
      if (!entry || !isSameRepository(entry, remote)) throw new Error('The host answered with a pull request FlexCrew could not read.');
      link(sessionName, entry);
      return deps.store.list(sessionName);
    },

    /** The user removes a pull request from the chat (nothing changes on the host). */
    unlink(sessionName: string, url: unknown): ChatPullRequest[] {
      if (typeof url !== 'string') throw new Error('Invalid pull request.');
      if (deps.store.unlink(sessionName, url)) deps.changed(sessionName);
      return deps.store.list(sessionName);
    },

    /** Open one of the chat's pull requests in the browser; only addresses the chat has. */
    open(sessionName: string, url: unknown): void {
      const entry = deps.store.list(sessionName).find(item => item.url === url);
      if (!entry) throw new Error('That pull request is not linked to this chat.');
      deps.openExternal(entry.url);
    },

    /** Read the state of a chat's pull requests now (the user asked, or the chat was opened). */
    refresh: refreshChat,

    /** Checks, failed logs and comments of one of the chat's pull requests (the agent's tool). */
    async feedback(sessionName: string, url: string): Promise<PullRequestFeedback> {
      const entry = deps.store.list(sessionName).find(item => item.url === url);
      if (!entry) throw new Error('That pull request is not linked to this chat.');
      const repository = deps.repositoryOf(sessionName);
      if (!repository) throw new Error('This chat has no project folder.');
      if (!isSameRepository(entry, await remoteOf(repository))) throw new Error('The chat\'s folder now belongs to another repository.');
      const feedback = await pullRequestFeedback(repository.folder, entry.number, repository.git);
      link(sessionName, withHostStatus(entry, feedback.pullRequest, now()));
      return feedback;
    },

    /** A chat was deleted. */
    forget(sessionName: string): void {
      try { deps.store.remove(sessionName); } catch { /* nothing kept */ }
    },

    /**
     * One look, once a minute: the open chat's pull requests every time, other chats' open ones
     * every `othersEvery` polls, a few chats at a time. Never two at once.
     */
    async poll(): Promise<void> {
      if (polling) return;
      polling = true;
      try {
        const open = deps.openChat();
        if (open) await refreshChat(open);
        polls += 1;
        if (polls % CHAT_PR_POLL.othersEvery !== 0) return;
        const others = Object.entries(deps.store.all())
          .filter(([name, list]) => name !== open && list.some(isActivePullRequest))
          .map(([name]) => name);
        if (others.length === 0) return;
        for (let index = 0; index < Math.min(CHAT_PR_POLL.chatsPerPoll, others.length); index++) {
          await refreshChat(others[(othersOffset + index) % others.length]!);
        }
        othersOffset = (othersOffset + CHAT_PR_POLL.chatsPerPoll) % others.length;
      } finally {
        polling = false;
      }
    },
  };
}

export type ChatPullRequestsHost = ReturnType<typeof createChatPullRequestsHost>;
