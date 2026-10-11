/** Chats shown beside the open one or in a window of their own. */
import { type IpcMainInvokeEvent } from 'electron';
import {
  listChatViews,
  readChatView,
  openBesideChat,
  closeBesideChat,
  getBesideState,
  sendBesideMessage,
  steerBesideChat,
  withdrawBesideSteer,
  steerChatWindow,
  withdrawChatWindowSteer,
  stageChatWindowFiles,
  interruptBesideChat,
  resolveBesideApproval,
  openChatWindow,
  getChatWindowState,
  sendChatWindowMessage,
  interruptChatWindow,
  resolveChatWindowApproval,
  openChatWindowInApp,
} from '../agentHost.js';

export function registerParallelChatIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  // Another chat shown beside the open one: read only.
  handle('chat-view:list', () => listChatViews());
  handle('chat-view:read', (_e, name: unknown) => readChatView(name));

  // A Code chat shown beside the open one, with its own composer. Every call names the chat it is for.
  handle('beside:open', (_e, name: unknown) => openBesideChat(name));
  handle('beside:close', () => closeBesideChat());
  handle('beside:state', (_e, name: unknown) => getBesideState(name));
  handle('beside:send', async (_e, name: unknown, text: unknown, attachments?: unknown) => ({ started: await sendBesideMessage(name, text, attachments), state: getBesideState(name) }));
  // "Add to this turn" for the chat beside the open one: the call names the chat, and any other is refused.
  handle('beside:steer', (_e, name: unknown, id: unknown, text: unknown) => steerBesideChat(name, id, text));
  handle('beside:withdraw-steer', (_e, name: unknown, id: unknown) => withdrawBesideSteer(name, id));
  handle('beside:interrupt', (_e, name: unknown) => interruptBesideChat(name));
  handle('beside:approve', (_e, name: unknown, id: unknown, choice: unknown) => resolveBesideApproval(name, id, choice));

  // A chat in its own window. The main window opens it; the window itself acts only on the chat it is
  // bound to (`chat-window:*`, scope `chat-window`: the page never names a chat).
  handle('chat-window:open', (_e, name: unknown) => openChatWindow(name));
  handle('chat-window:state', e => getChatWindowState(e.sender));
  handle('chat-window:send', (e, text: unknown, attachments?: unknown) => sendChatWindowMessage(e.sender, text, attachments));
  handle('chat-window:stage', (e, blobs: unknown) => stageChatWindowFiles(e.sender, blobs));
  // The same for a chat window: the host knows the window's chat, so the page names none.
  handle('chat-window:steer', (e, id: unknown, text: unknown) => steerChatWindow(e.sender, id, text));
  handle('chat-window:withdraw-steer', (e, id: unknown) => withdrawChatWindowSteer(e.sender, id));
  handle('chat-window:interrupt', e => interruptChatWindow(e.sender));
  handle('chat-window:approve', (e, id: unknown, choice: unknown) => resolveChatWindowApproval(e.sender, id, choice));
  handle('chat-window:open-in-app', e => openChatWindowInApp(e.sender));
}
