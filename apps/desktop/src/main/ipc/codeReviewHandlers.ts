/** Changes pane, worktree, timeline and model race of the open Code chat. */
import { type IpcMainInvokeEvent } from 'electron';
import {
  getCurrentState,
  races,
  timeline,
  getSessionChanges,
  revertSessionFile,
  enableWorktree,
  cleanupWorktree,
} from '../agentHost.js';
import { assertOpenChat as assertChat } from './openChatGuard.js';

export function registerCodeReviewIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  const assertOpenChat = (value: unknown): void => assertChat(value, getCurrentState()?.sessionName);

  // Changes pane: what the open chat changed, and rejecting one file's change.
  handle('review:changes', () => getSessionChanges());
  handle('review:revert-file', (_e, change: unknown, chat?: unknown) => { assertOpenChat(chat); return revertSessionFile(change); });

  // Per-chat Git worktrees (Code chats). The host validates everything and never deletes work unconfirmed.
  handle('worktree:enable', (_e, chat?: unknown) => { assertOpenChat(chat); return enableWorktree(); });
  handle('worktree:cleanup', (_e, name: unknown, confirmedLoss: unknown) => cleanupWorktree(name, confirmedLoss));

  // Timeline of the open Code chat. A fork opens the new chat, so the new state is returned.
  handle('timeline:view', () => timeline.view());
  handle('timeline:changes', (_e, turn: unknown) => timeline.changes(turn));
  handle('timeline:restore', (_e, turn: unknown, chat?: unknown) => { assertOpenChat(chat); return timeline.restoreFiles(turn); });
  handle('timeline:fork', async (_e, turn: unknown, chat?: unknown) => { assertOpenChat(chat); return { sessionName: await timeline.fork(turn), state: getCurrentState() }; });

  // Model race (Code): the user's own request. Starting pushes the new state, since the open chat changes.
  handle('race:options', () => races.options());
  handle('race:start', async (_e, input: unknown) => ({ group: await races.start(input), state: getCurrentState() }));
  handle('race:list', () => races.list());
  handle('race:report', (_e, id: unknown) => races.report(id));
  handle('race:run-tests', (_e, id: unknown) => races.runTests(id));
  handle('race:keep', (_e, id: unknown, sessionName: unknown) => races.keep(id, sessionName));
}
