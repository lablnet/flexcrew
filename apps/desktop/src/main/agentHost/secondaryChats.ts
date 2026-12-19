/**
 * Chats shown somewhere other than the main window's open chat: beside it in the dock, or in a window of their own.
 * Each has its own host (a `SessionHostRegistry` slot); everything here is addressed by the chat's name, or, for a
 * window, by the window itself, so a page can only ever act on the chat it shows. The host's pieces are injected.
 */
import type { WebContents } from 'electron';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { DesktopAgentState } from '../../shared/types.js';
import { MAX_EDIT_LENGTH } from '../../shared/limits.js';
import { assertChatName, chatNameOrNull } from '../../shared/chatName.js';
import { validateExistingAttachments } from '../attachmentValidation.js';
import { stageAttachmentBlobs } from '../attachmentHandlers.js';
import { buildAgentState as projectAgentState } from './state.js';
import type { DesktopHost } from './hostTypes.js';
import type { SessionHostRegistry } from './sessionHostRegistry.js';
import type { createSessionNotesHost } from '../sessions/sessionNotesHost.js';

/** A message typed in a chat beside the open one is bounded like any other typed message. */
const MAX_EDIT_LENGTH_FOR_BESIDE = MAX_EDIT_LENGTH;

export interface SecondaryChatsDeps {
  hosts: SessionHostRegistry<DesktopHost>;
  /** The open chat's session module (a proxy that follows the open chat). */
  agentSession: { listSessions(): Promise<Array<{ name: string; title?: string | null; archived?: boolean }>> };
  /** The cross-chat directory (what an agent could read with `read_session`). */
  directory: ReturnType<typeof createSessionNotesHost>['directory'];
  chatWindows: {
    send(chat: string, channel: string, payload: unknown): void;
    focus(chat: string): void;
    open(chat: string, title: string, onClosed: () => void): unknown;
    close(chat: string): void;
    chatOf(contents: WebContents | null | undefined): string | undefined;
  };
  sendToWindow(channel: string, payload: unknown): void;
  sendToPrimaryWindow(channel: string, payload: unknown): void;
  focusPrimaryWindow(): void;
  sessionStoreRoot(): string;
  maxRunningSessions(): number;
}

export function createSecondaryChats(deps: SecondaryChatsDeps) {
  const { hosts, agentSession, chatWindows, sendToWindow, sendToPrimaryWindow, focusPrimaryWindow, sessionStoreRoot } = deps;
  const sessionNotes = { directory: deps.directory };
  const desktopSettings = { store: { read: () => ({ preferences: { maxRunningSessions: deps.maxRunningSessions() } }) } };

  /**
   * Chats the user can show beside the open one. This is the cross-chat directory (same kind of
   * chat, not archived, bounded text of the last messages), so a chat shown beside another is exactly
   * what an agent could read with `read_session`. Read only: the open chat stays the only one that
   * can be written to.
   */
  async function listChatViews(): Promise<import('../../shared/types/chatView.js').ChatViewListItem[]> {
    const from = hosts.active.sessionName();
    if (!from) return [];
    // Between two chats of the same kind (Code or Cowork) the chat beside can be written to; any other is shown read only.
    const writable = (name: string) => canWriteBeside(from, name);
    return (await sessionNotes.directory.list(from)).map(({ name, title, working }) => ({ name, title, working, writable: writable(name) }));
  }

  async function readChatView(target: unknown): Promise<import('../../shared/types/chatView.js').ChatViewSnapshot | null> {
    const from = hosts.active.sessionName();
    const targetName = chatNameOrNull(target);
    if (!from || !targetName) return null;
    const messages = await sessionNotes.directory.read(from, targetName, 20);
    if (!messages) return null;
    const entry = (await sessionNotes.directory.list(from)).find(item => item.name === targetName);
    return entry ? { name: entry.name, title: entry.title, working: entry.working, writable: canWriteBeside(from, entry.name), messages } : null;
  }

  /** Whether the chat `name` can be written to beside the open chat `from`: both Code chats, or both Cowork chats. */
  function canWriteBeside(from: string, name: string): boolean {
    const mode = sessionModeForName(from);
    return (mode === 'build' || mode === 'cowork') && sessionModeForName(name) === mode;
  }

  /** State of the chat shown beside the open one, from its own host. */
  function besideStateOf(host: DesktopHost): DesktopAgentState | null {
    const { boot, config } = host.session;
    if (!boot || !config) return null;
    return {
      ...projectAgentState(boot.agent, config, sessionStoreRoot(), undefined, host.session.branches),
      processing: host.turns.processing,
    };
  }

  function pushWindowState(host: DesktopHost): void {
    const state = besideStateOf(host);
    if (state) chatWindows.send(state.sessionName, 'agent:state', state);
  }

  function pushBesideState(host: DesktopHost): void {
    const state = besideStateOf(host);
    if (state) sendToWindow('beside:event', { sessionName: state.sessionName, channel: 'agent:state', payload: state });
  }

  /** The chat shown beside the open one was taken (opened here, or moved to its own window): the pane stops showing it. */
  function besideTaken(name: string): void {
    sendToWindow('beside:taken', { sessionName: name });
  }

  /** The chat shown beside the open one, for a call addressed to `name`; anything else is refused. */
  function besideHostFor(name: unknown): DesktopHost {
    const host = hosts.beside;
    if (!host || typeof name !== 'string' || host.sessionName() !== name) throw new Error('That chat is not shown beside this one.');
    return host;
  }

  /**
   * Show a chat beside the open one and make it writable. It gets its own host, exactly like a
   * chat working in the background, so it never takes over the open chat's agent, folder, browser or
   * schedules (`isBeside` in the session module). Between two Code chats or two Cowork chats; any
   * other chat is shown read only.
   */
  async function openBesideChat(name: unknown): Promise<DesktopAgentState> {
    const open = hosts.active.sessionName();
    if (!open) throw new Error('Open a chat first.');
    assertChatName(name);
    if (!canWriteBeside(open, name)) throw new Error('Only a Code chat beside a Code chat, or a Cowork chat beside a Cowork chat, can be used.');
    if (!(await agentSession.listSessions()).some(chat => chat.name === name && !chat.archived)) throw new Error('That chat is not available.');
    const { host, reused } = hosts.openBeside(name);
    if (!reused) {
      try {
        await host.session.loadBesideChat(name);
      } catch (error) {
        hosts.closeBeside();
        throw error;
      }
    }
    const state = besideStateOf(host);
    if (!state) throw new Error('That chat could not be opened.');
    return state;
  }

  /**
   * Show a Code or Cowork chat in its own window. The window is bound to the chat here and writes to it through
   * its own host, exactly like the chat beside the open one; the main window does not open it as well
   * while the window is up (opening it from the list brings the window forward). A chat the main
   * window has open has to be closed there first. Closing the window releases an idle chat and leaves
   * a working one running in the background.
   */
  async function openChatWindow(name: unknown): Promise<void> {
    const open = hosts.active.sessionName();
    if (!open) throw new Error('Open a chat first.');
    assertChatName(name);
    if (sessionModeForName(name) !== 'build' && sessionModeForName(name) !== 'cowork') throw new Error('Only Code and Cowork chats can be shown in their own window.');
    if (name === open) throw new Error('This chat is open here. Open another chat first, then show this one in its own window.');
    if (hosts.isDetachedName(name)) { chatWindows.focus(name); return; }
    const chat = (await agentSession.listSessions()).find(entry => entry.name === name && !entry.archived);
    if (!chat) throw new Error('That chat is not available.');
    const fromBeside = hosts.besideName() === name;
    const { host, reused } = hosts.openDetached(name);
    if (fromBeside) besideTaken(name);
    if (!reused) {
      try {
        await host.session.loadBesideChat(name);
      } catch (error) {
        hosts.closeDetached(name);
        throw error;
      }
    }
    chatWindows.open(name, chat.title || name.replace(/-/g, ' '), () => hosts.closeDetached(name));
  }

  /** The chat a chat window is bound to; any other sender has none. */
  function windowHostFor(contents: WebContents): DesktopHost {
    const chat = chatWindows.chatOf(contents);
    const host = chat ? hosts.detached(chat) : undefined;
    if (!host) throw new Error('This window is not showing a chat.');
    return host;
  }

  function getChatWindowState(contents: WebContents): DesktopAgentState | null {
    return besideStateOf(windowHostFor(contents));
  }

  /** Stage files for the chat this window is bound to (the page never names a chat). */
  function stageChatWindowFiles(contents: WebContents, blobs: unknown): MessageAttachment[] {
    const name = windowHostFor(contents).sessionName();
    if (!name) throw new Error('This window has no chat.');
    return stageAttachmentBlobs(name, blobs);
  }

  async function sendChatWindowMessage(contents: WebContents, text: unknown, attachments?: unknown): Promise<{ started: boolean; state: DesktopAgentState | null }> {
    const host = windowHostFor(contents);
    // Files must already be staged for the chat this window is bound to.
    const staged = validateExistingAttachments(attachments, host.sessionName() ?? '');
    if (typeof text !== 'string' || text.length > MAX_EDIT_LENGTH_FOR_BESIDE || (!text.trim() && !staged?.length)) throw new Error('Invalid message.');
    if (!hosts.canStart(host)) {
      const cap = desktopSettings.store.read().preferences.maxRunningSessions;
      throw new Error(`${cap} chats are already working. Wait for one to finish or stop it, then send again.`);
    }
    return { started: await host.turns.sendUserMessage(text, undefined, staged?.length ? staged : undefined), state: besideStateOf(host) };
  }

  /**
   * A waiting message's id, text and files, as the steering calls take them: bounded strings, and
   * only files already staged for `chat` (`validateExistingAttachments`).
   */
  function steeringInput(id: unknown, text: unknown, attachments: unknown, chat: string): { id: string; text: string; attachments?: MessageAttachment[] } {
    if (typeof id !== 'string' || !id || id.length > 80 || typeof text !== 'string' || text.length > MAX_EDIT_LENGTH_FOR_BESIDE) throw new Error('Invalid message.');
    const files = attachments === undefined ? undefined : validateExistingAttachments(attachments, chat);
    if (!text.trim() && !files?.length) throw new Error('Invalid message.');
    return { id, text, attachments: files?.length ? files : undefined };
  }

  /** "Add to this turn" for the chat a window is bound to. False when its turn cannot take the message. */
  function steerChatWindow(contents: WebContents, id: unknown, text: unknown, attachments?: unknown): boolean {
    const host = windowHostFor(contents);
    const message = steeringInput(id, text, attachments, host.sessionName() ?? '');
    return host.turns.steer(message.id, message.text, message.attachments);
  }

  function withdrawChatWindowSteer(contents: WebContents, id: unknown): boolean {
    return typeof id === 'string' && id.length <= 80 && windowHostFor(contents).turns.withdrawSteer(id);
  }

  /** "Add to this turn" for the chat shown beside the open one. False when its turn cannot take the message. */
  function steerBesideChat(name: unknown, id: unknown, text: unknown, attachments?: unknown): boolean {
    const host = besideHostFor(name);
    const message = steeringInput(id, text, attachments, typeof name === 'string' ? name : '');
    return host.turns.steer(message.id, message.text, message.attachments);
  }

  function withdrawBesideSteer(name: unknown, id: unknown): boolean {
    return typeof id === 'string' && id.length <= 80 && besideHostFor(name).turns.withdrawSteer(id);
  }

  function interruptChatWindow(contents: WebContents): void {
    windowHostFor(contents).turns.interruptAgent();
  }

  function resolveChatWindowApproval(contents: WebContents, id: unknown, choice: unknown): void {
    if (typeof id !== 'string' || (choice !== 'once' && choice !== 'always' && choice !== 'deny')) throw new Error('Invalid answer.');
    windowHostFor(contents).turns.resolveApproval(id, choice);
  }

  /** "Open in the app" from a chat window: close the window and open the chat in the main window. */
  function openChatWindowInApp(contents: WebContents): void {
    const chat = chatWindows.chatOf(contents);
    if (!chat) throw new Error('This window is not showing a chat.');
    chatWindows.close(chat);
    // The window reports closing a moment later; the chat must be released now, or the main window refuses to open it.
    hosts.closeDetached(chat);
    focusPrimaryWindow();
    sendToPrimaryWindow('chat-window:open-in-main', { sessionName: chat });
  }

  /** Stop showing the chat beside the open one. A working chat keeps going in the background. */
  function closeBesideChat(): void {
    hosts.closeBeside();
  }

  /** The chat shown beside the open one, as it stands now. */
  function getBesideState(name: unknown): DesktopAgentState | null {
    const host = hosts.beside;
    return host && host.sessionName() === name ? besideStateOf(host) : null;
  }

  /** Send a message to the chat shown beside the open one. Refused at the cap on working chats. */
  async function sendBesideMessage(name: unknown, text: unknown, attachments?: unknown): Promise<boolean> {
    const host = besideHostFor(name);
    // Files must already be staged for exactly this chat; anything else is refused, never sent.
    const staged = typeof name === 'string' ? validateExistingAttachments(attachments, name) : undefined;
    if (typeof text !== 'string' || text.length > MAX_EDIT_LENGTH_FOR_BESIDE || (!text.trim() && !staged?.length)) throw new Error('Invalid message.');
    if (!hosts.canStart(host)) {
      const cap = desktopSettings.store.read().preferences.maxRunningSessions;
      throw new Error(`${cap} chats are already working. Wait for one to finish or stop it, then send again.`);
    }
    return host.turns.sendUserMessage(text, undefined, staged?.length ? staged : undefined);
  }

  function interruptBesideChat(name: unknown): void {
    besideHostFor(name).turns.interruptAgent();
  }

  function resolveBesideApproval(name: unknown, id: unknown, choice: unknown): void {
    if (typeof id !== 'string' || (choice !== 'once' && choice !== 'always' && choice !== 'deny')) throw new Error('Invalid answer.');
    besideHostFor(name).turns.resolveApproval(id, choice);
  }

  return {
    listChatViews,
    readChatView,
    openBesideChat,
    openChatWindow,
    getChatWindowState,
    stageChatWindowFiles,
    sendChatWindowMessage,
    steerChatWindow,
    withdrawChatWindowSteer,
    steerBesideChat,
    withdrawBesideSteer,
    interruptChatWindow,
    resolveChatWindowApproval,
    openChatWindowInApp,
    closeBesideChat,
    getBesideState,
    sendBesideMessage,
    interruptBesideChat,
    resolveBesideApproval,
    besideStateOf,
    pushWindowState,
    pushBesideState,
    besideTaken,
  };
}

export type SecondaryChats = ReturnType<typeof createSecondaryChats>;
