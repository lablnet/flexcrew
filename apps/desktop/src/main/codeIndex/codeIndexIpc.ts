import type { IpcMainInvokeEvent } from 'electron';
import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { browseOpenCodeIndex, manageOpenCodeIndex, searchOpenCodeIndex, watchOpenCodeIndex } from '../agentHost.js';

/** Where a window is following the project index, so one window follows one project at a time. */
interface Following {
  stop?: () => void;
  cleanupDestroyed?: () => void;
}

export const CODE_INDEX_STATUS_CHANNEL = 'code-index:status';

/**
 * The code index calls of the project pane. All of them name the chat they were made for and the
 * host refuses any but the open Code chat, so a stale pane cannot act on another project. The
 * status is pushed to the window that is following it, on change, instead of being polled.
 */
export function registerCodeIndexIpcHandlers(handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void): void {
  const following = new Map<number, Following>();
  const stopFollowing = (windowId: number) => {
    const current = following.get(windowId);
    if (!current) return;
    following.delete(windowId);
    current.cleanupDestroyed?.();
    current.stop?.();
  };

  handle('code-index:control', (_event, action: unknown, sessionName: unknown) => manageOpenCodeIndex(action, sessionName));
  handle('code-index:search', (_event, request: unknown, sessionName: unknown) => searchOpenCodeIndex(request, sessionName));

  handle('code-index:browse', (_event, request: unknown, sessionName: unknown) => browseOpenCodeIndex(request, sessionName));

  handle('code-index:watch', async (event, sessionName: unknown): Promise<CodeIndexStatus> => {
    const windowId = event.sender.id;
    stopFollowing(windowId);
    const entry: Following = {};
    following.set(windowId, entry);
    let result: { status: CodeIndexStatus; unsubscribe: () => void };
    try {
      result = await watchOpenCodeIndex(sessionName, next => {
        if (!event.sender.isDestroyed()) event.sender.send(CODE_INDEX_STATUS_CHANNEL, { sessionName, status: next });
      });
    } catch (error) {
      if (following.get(windowId) === entry) following.delete(windowId);
      throw error;
    }
    const { status, unsubscribe } = result;
    // Another watch, an unwatch, or window destruction came in while this one was starting: drop it.
    if (event.sender.isDestroyed() || following.get(windowId) !== entry) {
      unsubscribe();
      if (following.get(windowId) === entry) following.delete(windowId);
      return status;
    }
    const onDestroyed = () => {
      if (following.get(windowId) === entry) stopFollowing(windowId);
      else unsubscribe();
    };
    entry.stop = unsubscribe;
    entry.cleanupDestroyed = () => {
      if (!event.sender.isDestroyed()) event.sender.removeListener('destroyed', onDestroyed);
    };
    event.sender.once('destroyed', onDestroyed);
    return status;
  });

  handle('code-index:unwatch', (event) => { stopFollowing(event.sender.id); });
}
