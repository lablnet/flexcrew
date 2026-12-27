/**
 * Desktop rules for per-chat worktrees: when the toggle is offered, turning it on for the open
 * Code chat, finding a chat's worktree again, and removing one safely. Git and disk work is in
 * core `services/worktree/`; everything Electron- or host-specific arrives through `deps`, so the
 * rules are tested with a real temporary repository and fake host.
 */
import {
  canUseWorktree, createSessionWorktree, describeWorktreeLoss, findSessionWorktree, hasWork, idleWorktrees,
  removeSessionWorktree, touchSessionWorktree, worktreeWork, type SessionWorktree, type WorktreeWork,
} from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import { localRepoAccess, type RepoAccess } from '@flexcrew/core/services/remote/repoAccess.js';
import type { WorktreeIndex } from '@flexcrew/core/services/worktree/worktreeIndex.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { WorktreeCleanupResult, WorktreeState } from '../../shared/types/worktree.js';

export interface WorktreeChat {
  sessionName: string;
  mode: AgentMode;
  /** The project folder chosen for Code chats. */
  codeFolder: string | null;
  /** Folder the chat's agent is working in right now. */
  projectRoot: string;
  processing: boolean;
  /** Whether the chat already has messages. */
  started: boolean;
  /** The chat works in a folder on another machine (`codeFolder` is that folder). */
  remote?: boolean;
  /** An incognito chat: a worktree (a branch and a folder) would outlive it, so it gets none. */
  incognito?: boolean;
}

export interface WorktreeHostDeps {
  index: WorktreeIndex;
  current(): WorktreeChat | null;
  branchPrefix(): string;
  /** Load the open chat again with `folder` as its workspace. */
  reopen(sessionName: string, folder: string): Promise<unknown>;
  /** Whether a chat is working (open or in the background). */
  isWorking(sessionName: string): boolean;
  now?(): Date;
  /** The disk and Git a chat's folder is on; this computer's unless the chat works on a machine. */
  accessOf?(sessionName: string): RepoAccess;
  /** Whether the chat works on another machine (its worktree is then reached over ssh). */
  isRemote?(sessionName: string): boolean;
  /** A chat's worktree was removed; a chat on a machine goes back to the repository folder. */
  onRemoved?(sessionName: string, worktree: SessionWorktree): void;
}

const OFF: WorktreeState = { available: false, enabled: false, branch: null, path: null };
const AVAILABILITY_TTL_MS = 5000;
const REMOTE_AVAILABILITY_TTL_MS = 60_000;

export function createWorktreeHost(deps: WorktreeHostDeps) {
  const now = () => deps.now?.() ?? new Date();
  // State is asked for often; asking Git each time would be wasteful.
  let cached: { folder: string; available: boolean; at: number; ttl: number } | null = null;
  const accessOf = (sessionName: string): RepoAccess => deps.accessOf?.(sessionName) ?? localRepoAccess;
  const isRemote = (sessionName: string): boolean => deps.isRemote?.(sessionName) ?? false;
  const available = (sessionName: string, folder: string): boolean => {
    if (cached && cached.folder === folder && now().getTime() - cached.at < cached.ttl) return cached.available;
    // Asking a machine is a round trip over ssh: ask less often.
    cached = { folder, available: canUseWorktree(folder, accessOf(sessionName)), at: now().getTime(), ttl: isRemote(sessionName) ? REMOTE_AVAILABILITY_TTL_MS : AVAILABILITY_TTL_MS };
    return cached.available;
  };

  /** The worktree a chat is linked to, if both the link and the worktree still exist. */
  function linked(sessionName: string): SessionWorktree | null {
    const link = deps.index.get(sessionName);
    if (!link) return null;
    const worktree = findSessionWorktree(link.repoRoot, sessionName, accessOf(sessionName));
    // The worktree was removed outside FlexCrew: the link points at nothing.
    if (!worktree) deps.index.remove(sessionName);
    return worktree;
  }

  /** What the Worktree toggle shows for the open chat. */
  function state(): WorktreeState {
    const chat = deps.current();
    if (!chat || chat.mode !== 'build' || chat.incognito) return OFF;
    // A chat on a machine is shown from the link alone: asking the machine on every state read would stall the app.
    const link = chat.remote ? deps.index.get(chat.sessionName) : null;
    if (link) return { available: true, enabled: true, branch: link.branch ?? null, path: link.path };
    const worktree = chat.remote ? null : linked(chat.sessionName);
    if (worktree) return { available: true, enabled: true, branch: worktree.branch, path: worktree.path };
    // The toggle only matters for a chat that has not started; a machine is not asked for the rest.
    if (chat.remote && chat.started) return OFF;
    return chat.codeFolder && available(chat.sessionName, chat.codeFolder) ? { available: true, enabled: false, branch: null, path: null } : OFF;
  }

  /**
   * Where a Code chat should open: its worktree when it has one (marked as used), otherwise
   * `fallback`. Also says which project the worktree belongs to, so the folder shown can follow.
   */
  function resolveFolder(sessionName: string, fallback: string): { folder: string; repoRoot: string | null } {
    const worktree = linked(sessionName);
    if (!worktree) return { folder: fallback, repoRoot: null };
    touchSessionWorktree(worktree, now, accessOf(sessionName));
    return { folder: worktree.path, repoRoot: worktree.repoRoot };
  }

  /** Turn the toggle on: give the open Code chat its own worktree and continue there. */
  async function enable(options: { branchSlug?: string } = {}): Promise<WorktreeState> {
    const chat = deps.current();
    if (!chat || chat.mode !== 'build') throw new Error('Worktrees are for Code chats.');
    if (chat.incognito) throw new Error('An incognito chat cannot have a worktree: its branch and folder would outlive the chat.');
    if (chat.processing) throw new Error('Wait for the current task to finish, then turn the worktree on.');
    if (chat.remote ? deps.index.get(chat.sessionName) : linked(chat.sessionName)) return state();
    // Work already done in the project folder would not be in a fresh worktree.
    if (chat.started) throw new Error('Start a new chat to use a worktree. This chat has already been working in the project folder.');
    if (!chat.codeFolder) throw new Error('Choose a project folder first.');
    const access = accessOf(chat.sessionName);
    if (!canUseWorktree(chat.codeFolder, access)) throw new Error('This folder is not a Git repository with at least one commit.');

    const worktree = createSessionWorktree({ folder: chat.codeFolder, sessionName: chat.sessionName, branchPrefix: deps.branchPrefix(), branchSlug: options.branchSlug, now, access });
    deps.index.set(chat.sessionName, { repoRoot: worktree.repoRoot, path: worktree.path, branch: worktree.branch, baseCommit: worktree.baseCommit });
    await deps.reopen(chat.sessionName, worktree.path);
    return state();
  }

  /**
   * Remove a chat's worktree (the chat was archived or deleted, or the user asked). Nothing is
   * removed while it holds work until the caller passes back the loss the user confirmed.
   */
  function cleanup(sessionName: string, confirmedLoss?: WorktreeWork): WorktreeCleanupResult {
    const worktree = linked(sessionName);
    if (!worktree) return { status: 'none' };
    if (deps.isWorking(sessionName)) throw new Error('This chat is still working. Stop it before removing its worktree.');
    if (deps.current()?.sessionName === sessionName) throw new Error('Open another chat first, then remove this chat\'s worktree.');
    const result = removeSessionWorktree(worktree, confirmedLoss, accessOf(sessionName));
    if (result.status === 'needs-confirmation') {
      return { status: 'needs-confirmation', branch: worktree.branch, work: result.work, lines: describeWorktreeLoss(result.work) };
    }
    deps.index.remove(sessionName);
    deps.onRemoved?.(sessionName, worktree);
    return { status: 'removed', branch: worktree.branch };
  }

  /**
   * Worktrees unused for 30 days. Those holding nothing are removed; those holding work are
   * returned so the user can be asked, never removed here. Chats that are open or working are skipped.
   */
  function sweepIdle(): { removed: string[]; needConfirmation: string[] } {
    const removed: string[] = [];
    const needConfirmation: string[] = [];
    const open = deps.current()?.sessionName;
    // Worktrees on a machine are never swept: that would mean reaching every machine at startup.
    const worktrees = deps.index.entries().filter(entry => !isRemote(entry.sessionName)).flatMap(entry => linked(entry.sessionName) ?? []);
    for (const worktree of idleWorktrees(worktrees, now())) {
      if (worktree.sessionName === open || deps.isWorking(worktree.sessionName)) continue;
      try {
        if (hasWork(worktreeWork(worktree, accessOf(worktree.sessionName)))) {
          needConfirmation.push(worktree.sessionName);
          continue;
        }
        if (removeSessionWorktree(worktree, undefined, accessOf(worktree.sessionName)).status === 'removed') {
          deps.index.remove(worktree.sessionName);
          removed.push(worktree.sessionName);
        }
      } catch {
        // A worktree Git cannot read is left alone.
      }
    }
    return { removed, needConfirmation };
  }

  /** The commit a chat's worktree started from (what its changes are measured against), if it has one. */
  function baseCommit(sessionName: string): string | undefined {
    // A chat on a machine keeps it in the link; the machine is not asked for it each time.
    if (isRemote(sessionName)) return deps.index.get(sessionName)?.baseCommit;
    return linked(sessionName)?.baseCommit;
  }

  /** Link a chat to a worktree that was created for it elsewhere (a fork). */
  function adopt(sessionName: string, worktree: Pick<SessionWorktree, 'repoRoot' | 'path' | 'branch' | 'baseCommit'>): void {
    deps.index.set(sessionName, { repoRoot: worktree.repoRoot, path: worktree.path, branch: worktree.branch, baseCommit: worktree.baseCommit });
  }

  return { state, resolveFolder, enable, cleanup, sweepIdle, baseCommit, adopt };
}

export type WorktreeHost = ReturnType<typeof createWorktreeHost>;
