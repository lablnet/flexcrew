/**
 * Where any chat's repository is, open or not. One rule, with the lookups injected so it is tested
 * without Electron:
 *  - a chat on another machine works there, with that machine's Git and sign-ins;
 *  - the open Code chat answers from its live workspace;
 *  - a chat in a worktree works in it, otherwise in the folder the chat last worked in.
 */
import type { ChatRepository } from './chatPullRequestsHost.js';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';

export interface ChatRepositoryLookups {
  /** The chat's machine and its folder there, when it runs on another machine. */
  remote(sessionName: string): { folder: string; git: PullRequestDeps } | null;
  /** The live folder of the chat that is open as a Code chat, when `sessionName` is that chat. */
  openCodeFolder(sessionName: string): string | null;
  worktreePath(sessionName: string): string | null;
  /** The folder the chat last worked in. */
  lastFolder(sessionName: string): string | null;
  /** Git and the host's CLI on this computer. */
  local: PullRequestDeps;
}

export function createChatRepositoryResolver(lookups: ChatRepositoryLookups): (sessionName: string) => ChatRepository | null {
  return sessionName => {
    const remote = lookups.remote(sessionName);
    if (remote) return { folder: lookups.worktreePath(sessionName) ?? remote.folder, git: remote.git };
    const open = lookups.openCodeFolder(sessionName);
    if (open) return { folder: open, git: lookups.local };
    const folder = lookups.worktreePath(sessionName) ?? lookups.lastFolder(sessionName);
    return folder ? { folder, git: lookups.local } : null;
  };
}
