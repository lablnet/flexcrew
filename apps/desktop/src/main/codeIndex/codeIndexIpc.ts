import type { IpcMainInvokeEvent } from 'electron';
import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { manageOpenCodeIndex, searchOpenCodeIndex, watchOpenCodeIndex } from '../agentHost.js';

/** Where a window is following the project index, so one window follows one project at a time. */
interface Following {
  stop?: () => void;
}

export const CODE_INDEX_STATUS_CHANNEL = 'code-index:status';

/**
 * The code index calls of the project pane. All of them name the chat they were made for and the
 * host refuses any but the open Code chat, so a stale pane cannot act on another project. The
 * status is pushed to the window that is following it, on change, instead of being polled.
 */
export function registerCodeIndexIpcHandlers(handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void): void {
  const following = new Map<number, Following>();
  const stopFollowing = (windowId: number) => { following.get(windowId)?.stop?.(); following.delete(windowId); };

  handle('code-index:control', (_event, action: unknown, sessionName: unknown) => manageOpenCodeIndex(action, sessionName));
  handle('code-index:search', (_event, request: unknown, sessionName: unknown) => searchOpenCodeIndex(request, sessionName));

  handle('code-index:watch', async (event, sessionName: unknown): Promise<CodeIndexStatus> => {
    const windowId = event.sender.id;
    stopFollowing(windowId);
    const entry: Following = {};
    following.set(windowId, entry);
    const { status, unsubscribe } = await watchOpenCodeIndex(sessionName, next => {
      if (!event.sender.isDestroyed()) event.sender.send(CODE_INDEX_STATUS_CHANNEL, { sessionName, status: next });
    });
    // Another watch or an unwatch came in while this one was starting: this one is not wanted.
    if (following.get(windowId) !== entry) { unsubscribe(); return status; }
    entry.stop = unsubscribe;
    event.sender.once('destroyed', () => { if (following.get(windowId) === entry) stopFollowing(windowId); else unsubscribe(); });
    return status;
  });

  handle('code-index:unwatch', (event) => { stopFollowing(event.sender.id); });
}
