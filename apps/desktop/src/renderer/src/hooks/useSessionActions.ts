import { useCallback, useState } from 'react';
import type { WorktreeCleanupResult } from '../../../shared/types/worktree.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { forgetChatState } from '../lib/layout/chatStateCleanup.js';

interface SessionActionsOptions {
  refreshSessions: () => Promise<void>;
  activeSession: string | undefined;
  /** Called after the open chat was deleted, so the app can move to a fresh one. */
  onActiveDeleted: () => void;
}


/**
 * Pin, archive and delete for saved chats. Every action refreshes the list afterwards so the UI
 * reflects the database, and reports failure as a message (never an unhandled rejection).
 */
export function useSessionActions({ refreshSessions, activeSession, onActiveDeleted }: SessionActionsOptions) {
  /** Refreshing is best-effort: a failed refresh must not turn a successful action into an error. */
  const refresh = useCallback(async () => { try { await refreshSessions(); } catch { /* list stays as it was */ } }, [refreshSessions]);

  /** Runs a boolean IPC call, then refreshes. Resolves to an error message, or null on success. */
  const runFlag = useCallback(async (call: () => Promise<boolean>, failure: string): Promise<string | null> => {
    try {
      return (await call()) ? null : failure;
    } catch (error) {
      return ipcErrorMessage(error, failure);
    } finally {
      await refresh();
    }
  }, [refresh]);

  const pin = useCallback(
    (name: string, pinned: boolean) => runFlag(() => window.agentApi.setSessionPinned(name, pinned), 'Could not update the pin. The chat may have been deleted.'),
    [runFlag],
  );

  /** A worktree that holds work and so needs the user's word before it is removed. */
  const [worktreeLoss, setWorktreeLoss] = useState<{ sessionName: string; result: Extract<WorktreeCleanupResult, { status: 'needs-confirmation' }> } | null>(null);
  const [worktreeBusy, setWorktreeBusy] = useState(false);
  const [worktreeError, setWorktreeError] = useState<string | null>(null);

  /**
   * An archived chat no longer needs its worktree. One without work is removed at once; one with
   * uncommitted or unpushed work is only removed after the user has seen what would be lost.
   */
  const cleanUpWorktree = useCallback(async (name: string) => {
    try {
      const result = await window.agentApi.cleanupWorktree(name);
      if (result.status === 'needs-confirmation') setWorktreeLoss({ sessionName: name, result });
    } catch {
      // The chat is open or working: its worktree simply stays.
    }
  }, []);

  const confirmWorktreeLoss = useCallback(async () => {
    if (!worktreeLoss) return;
    setWorktreeBusy(true);
    setWorktreeError(null);
    try {
      const result = await window.agentApi.cleanupWorktree(worktreeLoss.sessionName, worktreeLoss.result.work);
      // Something changed in the worktree meanwhile: show the new state instead of deleting it.
      setWorktreeLoss(result.status === 'needs-confirmation' ? { sessionName: worktreeLoss.sessionName, result } : null);
    } catch (error) {
      setWorktreeError(ipcErrorMessage(error, 'The worktree could not be removed.'));
    } finally {
      setWorktreeBusy(false);
    }
  }, [worktreeLoss]);

  const keepWorktree = useCallback(() => { setWorktreeLoss(null); setWorktreeError(null); }, []);

  const archive = useCallback(
    async (name: string, archived: boolean) => {
      const failure = await runFlag(() => window.agentApi.setSessionArchived(name, archived), 'Could not update the archive. The chat may have been deleted.');
      if (!failure && archived) await cleanUpWorktree(name);
      return failure;
    },
    [runFlag, cleanUpWorktree],
  );

  /** Deletes a chat. Resolves to an error message to show, or null on success. */
  const remove = useCallback(async (name: string): Promise<string | null> => {
    try {
      const removed = await window.agentApi.deleteSession(name);
      if (removed) forgetChatState(name);
      await refresh();
      if (!removed) return 'That chat could not be found. It may already have been deleted.';
      if (name === activeSession) onActiveDeleted();
      return null;
    } catch (error) {
      await refresh();
      return ipcErrorMessage(error, 'Could not delete the chat.');
    }
  }, [refresh, activeSession, onActiveDeleted]);

  /** Archives or restores many chats with a single list refresh. Reports how many changed. */
  const archiveMany = useCallback(async (names: string[], archived: boolean): Promise<{ done: number; failed: number }> => {
    const results = await Promise.allSettled(names.map(name => window.agentApi.setSessionArchived(name, archived)));
    await refresh();
    const done = results.filter(result => result.status === 'fulfilled' && result.value).length;
    return { done, failed: names.length - done };
  }, [refresh]);

  /**
   * Deletes many chats one at a time (each purges its own checkpoints, so they must not race),
   * continuing past failures and refreshing the list once at the end.
   */
  const removeMany = useCallback(async (names: string[]): Promise<{ deleted: number; failed: Array<{ name: string; message: string }> }> => {
    let deleted = 0;
    let activeDeleted = false;
    const failed: Array<{ name: string; message: string }> = [];
    for (const name of names) {
      try {
        if (await window.agentApi.deleteSession(name)) { forgetChatState(name); deleted += 1; if (name === activeSession) activeDeleted = true; }
        else failed.push({ name, message: 'Not found (it may already be deleted).' });
      } catch (error) {
        failed.push({ name, message: ipcErrorMessage(error, 'Could not delete.') });
      }
    }
    await refresh();
    if (activeDeleted) onActiveDeleted();
    return { deleted, failed };
  }, [refresh, activeSession, onActiveDeleted]);

  return {
    pin, archive, remove, archiveMany, removeMany,
    /** Pending confirmation for a worktree that holds work; rendered by `WorktreeLossDialog`. */
    worktreeLoss: { pending: worktreeLoss?.result ?? null, busy: worktreeBusy, error: worktreeError, confirm: confirmWorktreeLoss, keep: keepWorktree },
  };
}
