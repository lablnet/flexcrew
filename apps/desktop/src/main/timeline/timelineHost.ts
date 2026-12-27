/**
 * Desktop side of the Timeline for the open Code chat. The rules (turns, per-turn changes, the
 * files after a turn, the fork worktree) are in core `services/timeline/`; this supplies the
 * chat's messages and snapshots and creates the forked chat. Dependencies are injected so it is
 * tested without Electron.
 */
import type { EditSnapshot } from '@flexcrew/core/services/agent/editSnapshotStore.js';
import { countLineChanges } from '@flexcrew/core/services/review/changes.js';
import { restoreFilesAfterTurn } from '@flexcrew/core/services/timeline/restore.js';
import { createForkWorktree } from '@flexcrew/core/services/timeline/fork.js';
import { buildTimeline, filesAfterTurn, historyThroughTurn, turnChanges, type TimelineMessage } from '@flexcrew/core/services/timeline/timeline.js';
import type { RepoAccess } from '@flexcrew/core/services/remote/repoAccess.js';
import type { SessionWorktree } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import type { TimelineView, TurnChangeView } from '../../shared/types/timeline.js';

export interface TimelineChat<M extends TimelineMessage = TimelineMessage> {
  sessionName: string;
  folder: string;
  processing: boolean;
  messages: readonly M[];
  snapshots: readonly EditSnapshot[];
  /** Old snapshots have been dropped (the store is full). */
  snapshotsDropped: boolean;
  /** A file's text on disk now; null when it does not exist or may not be read. */
  readFile(file: string): string | null;
  /** An incognito chat: a fork would be a saved copy of it, so it cannot be forked. */
  incognito?: boolean;
  /** Set for a chat on another machine: where its folder is, and how to make the forked chat work there too. */
  remote?: { access: RepoAccess; register(sessionName: string, worktreeFolder: string): void };
}

export interface TimelineHostDeps<M extends TimelineMessage = TimelineMessage> {
  /** The open chat when it is a Code chat with a folder; null otherwise. */
  current(): TimelineChat<M> | null;
  canUseWorktree(folder: string, access?: RepoAccess): boolean;
  branchPrefix(): string | undefined;
  newChatName(): string;
  saveHistory(sessionName: string, messages: M[]): Promise<void>;
  /** Remember which worktree the new chat works in. */
  adoptWorktree(sessionName: string, worktree: SessionWorktree): void;
  openChat(sessionName: string): Promise<void>;
  /** A fork was made: lets the host remember which chat it came from. */
  onForked?(parent: string, child: string): void;
}

const NOT_GIT = 'Forking needs a Git repository with at least one commit, because the fork gets its own worktree.';

export function createTimelineHost<M extends TimelineMessage>(deps: TimelineHostDeps<M>) {
  function chat(): TimelineChat<M> {
    const open = deps.current();
    if (!open) throw new Error('The timeline is available in Code chats that have a project folder.');
    return open;
  }

  function turnIndex(value: unknown, turns: number): number {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value >= turns) throw new Error('That turn does not exist.');
    return value;
  }

  return {
    async view(): Promise<TimelineView> {
      const open = chat();
      return {
        turns: buildTimeline(open.messages, open.snapshots, { snapshotsDropped: open.snapshotsDropped }),
        forkProblem: deps.canUseWorktree(open.folder, open.remote?.access) ? undefined : NOT_GIT,
      };
    },

    /** What one turn changed, with line counts. */
    async changes(turn: unknown): Promise<TurnChangeView[]> {
      const open = chat();
      const turns = buildTimeline(open.messages, open.snapshots, { snapshotsDropped: open.snapshotsDropped });
      const index = turnIndex(turn, turns.length ? turns[turns.length - 1]!.index + 1 : 0);
      return turnChanges(open.messages, open.snapshots, index, open.readFile).map(change => ({ ...change, ...countLineChanges(change.before ?? '', change.after ?? '') }));
    },

    /**
     * Put the files later turns changed back as they were after `turn`. The conversation stays. What is replaced
     * is first saved under `.flexcrew/rewind-backups/`. Refused while the chat works or when old snapshots were dropped.
     */
    async restoreFiles(turn: unknown): Promise<{ restored: number; removed: number; backup: string | null; note: string }> {
      const open = chat();
      if (open.processing) throw new Error('Wait for the current task to finish before restoring files.');
      const turns = buildTimeline(open.messages, open.snapshots, { snapshotsDropped: open.snapshotsDropped });
      const index = turnIndex(turn, turns.length ? turns[turns.length - 1]!.index + 1 : 0);
      const row = turns.find(entry => entry.index === index);
      if (!row) throw new Error('That turn does not exist.');
      if (row.forkProblem) throw new Error(row.forkProblem.replace(/fork/gi, 'restore'));
      const result = restoreFilesAfterTurn({ folder: open.folder, filesAfterTurn: filesAfterTurn(open.messages, open.snapshots, index), access: open.remote?.access });
      const total = result.restored.length + result.removed.length;
      return {
        restored: result.restored.length, removed: result.removed.length, backup: result.backup,
        note: `I restored the project files to how they were after your turn ${index + 1} ("${row.title}"): ${total} file${total === 1 ? '' : 's'} changed back. Carry on from there; ignore edits you made after that turn.`,
      };
    },

    /**
     * A new chat with the conversation up to the end of `turn`, in a new worktree that holds the
     * files as they were then. The chat it was forked from is not changed. Returns the new name.
     */
    async fork(turn: unknown): Promise<string> {
      const open = chat();
      if (open.processing) throw new Error('Wait for the current task to finish before forking.');
      if (open.incognito) throw new Error('An incognito chat cannot be forked: the new chat would be saved.');
      if (!deps.canUseWorktree(open.folder, open.remote?.access)) throw new Error(NOT_GIT);
      const turns = buildTimeline(open.messages, open.snapshots, { snapshotsDropped: open.snapshotsDropped });
      const index = turnIndex(turn, turns.length ? turns[turns.length - 1]!.index + 1 : 0);
      const row = turns.find(entry => entry.index === index);
      if (!row) throw new Error('That turn does not exist.');
      if (row.forkProblem) throw new Error(row.forkProblem);

      const sessionName = deps.newChatName();
      const worktree = createForkWorktree({
        sourceFolder: open.folder, sessionName, branchPrefix: deps.branchPrefix(),
        filesAfterTurn: filesAfterTurn(open.messages, open.snapshots, index),
        access: open.remote?.access,
      });
      deps.adoptWorktree(sessionName, worktree);
      // The fork works on the same machine, in its new worktree.
      open.remote?.register(sessionName, worktree.path);
      await deps.saveHistory(sessionName, historyThroughTurn(open.messages, index));
      deps.onForked?.(open.sessionName, sessionName);
      await deps.openChat(sessionName);
      return sessionName;
    },
  };
}
