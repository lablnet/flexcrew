import { useCallback } from 'react';

interface SessionActionsOptions {
  refreshSessions: () => Promise<void>;
  activeSession: string | undefined;
  /** Called after the open chat was deleted, so the app can move to a fresh one. */
  onActiveDeleted: () => void;
}

const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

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
      return messageOf(error, failure);
    } finally {
      await refresh();
    }
  }, [refresh]);

  const pin = useCallback(
    (name: string, pinned: boolean) => runFlag(() => window.agentApi.setSessionPinned(name, pinned), 'Could not update the pin. The chat may have been deleted.'),
    [runFlag],
  );

  const archive = useCallback(
    (name: string, archived: boolean) => runFlag(() => window.agentApi.setSessionArchived(name, archived), 'Could not update the archive. The chat may have been deleted.'),
    [runFlag],
  );

  /** Deletes a chat. Resolves to an error message to show, or null on success. */
  const remove = useCallback(async (name: string): Promise<string | null> => {
    try {
      const removed = await window.agentApi.deleteSession(name);
      await refresh();
      if (!removed) return 'That chat could not be found. It may already have been deleted.';
      if (name === activeSession) onActiveDeleted();
      return null;
    } catch (error) {
      await refresh();
      return messageOf(error, 'Could not delete the chat.');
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
        if (await window.agentApi.deleteSession(name)) { deleted += 1; if (name === activeSession) activeDeleted = true; }
        else failed.push({ name, message: 'Not found (it may already be deleted).' });
      } catch (error) {
        failed.push({ name, message: messageOf(error, 'Could not delete.') });
      }
    }
    await refresh();
    if (activeDeleted) onActiveDeleted();
    return { deleted, failed };
  }, [refresh, activeSession, onActiveDeleted]);

  return { pin, archive, remove, archiveMany, removeMany };
}
