import { gitHostTokens } from '../git/gitHostTokensRuntime.js';
import { parseTokenKind } from '../git/gitHostTokens.js';
import { type IpcMainInvokeEvent } from 'electron';
import { parseChatName } from '../../shared/chatName.js';
import { agentReadiness } from '../agentReadiness.js';
import { parseStagedBlobs, validateExistingAttachments } from '../attachmentValidation.js';
import {
  initAgent,
  listSessions,
  renameSession,
  setSessionPinned,
  setSessionArchived,
  searchSessions,
  deleteSession,
  editMessage,
  switchMessageVersion,
  switchSession,
  createSession,
  sendUserMessage,
  interruptAgent,
  resolveApproval,
  resolveQA,
  cancelQA,
  getCurrentState,
  isAtRunningCap,
  listSlashCommands,
  listSkills,
  setAgentMode,
  setPermissionMode,
  resumeBudget, dismissSessionNote, setSessionNotesBlocked, pullRequests, issues, races, timeline, getScheduleAutomation, pollScheduleTriggers,
  getSessionChanges,
  revertSessionFile,
  enableWorktree,
  cleanupWorktree,
  sweepIdleWorktrees,
  getSessionActivity,
  interruptSession,
  raiseBudgetLimit,
  sideChat,
  listChatViews,
  readChatView,
  openBesideChat,
  closeBesideChat,
  getBesideState,
  sendBesideMessage,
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
import type { StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SideChatRequest } from '../../shared/types/sideChat.js';
import type { SendMessageResult } from '../../shared/types/api.js';
import { MAX_EDIT_LENGTH } from '../../shared/limits.js';
import { isStaleChat, requestedChat, STALE_CHAT_MESSAGE } from './openChatGuard.js';

export function registerSessionIpcHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  const watchedSideChatOwners = new WeakSet<IpcMainInvokeEvent['sender']>();
  let sweptWorktrees = false;

  handle('side-chat:send', (event, request: SideChatRequest) =>
    sideChat.send(event.sender.id, request, update => {
      if (!event.sender.isDestroyed()) event.sender.send('side-chat:update', update);
    })
  );

  handle('side-chat:stop', (event, id: string) => sideChat.stop(event.sender.id, id));
  handle('side-chat:discard', (event, id: string) => sideChat.discard(event.sender.id, id));

  handle('agent:init', async (event, projectRoot?: string) => {
    const { sender } = event;
    if (!watchedSideChatOwners.has(sender)) {
      const owner = sender.id;
      watchedSideChatOwners.add(sender);
      sender.once('destroyed', () => void sideChat.detach(owner));
    }
    await sideChat.detach();
    const state = await initAgent(projectRoot);
    agentReadiness.markReady();
    // Once per window: tidy worktrees nobody has used for a month (never ones that hold work).
    if (!sweptWorktrees) {
      sweptWorktrees = true;
      setTimeout(sweepIdleWorktrees, 5000).unref();
    }
    return state;
  });

  handle('agent:list-sessions', () => listSessions());

  /** Validate at the IPC boundary: renderer input is never trusted. */
  const requireId = (value: unknown, label: string): string => {
    return parseChatName(value, label);
  };
  const requireName = (name: unknown): string => requireId(name, 'chat name');
  /** Throws when the call was made for a chat that is no longer the open one. */
  const assertOpenChat = (value: unknown): void => {
    if (isStaleChat(requestedChat(value), getCurrentState()?.sessionName)) throw new Error(STALE_CHAT_MESSAGE);
  };
  handle('agent:edit-message', (_e, messageId: unknown, text: unknown, chat?: unknown) => {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_EDIT_LENGTH) throw new Error('Invalid message text.');
    if (isStaleChat(requestedChat(chat), getCurrentState()?.sessionName)) return false;
    return editMessage(requireId(messageId, 'message id'), text);
  });

  handle('agent:switch-message-version', (_e, forkId: unknown, index: unknown, chat?: unknown) => {
    if (typeof index !== 'number' || !Number.isInteger(index)) throw new Error('Invalid version.');
    if (isStaleChat(requestedChat(chat), getCurrentState()?.sessionName)) return false;
    return switchMessageVersion(requireId(forkId, 'version group id'), index);
  });

  handle('agent:set-session-pinned', (_e, name: unknown, pinned: unknown) => {
    if (typeof pinned !== 'boolean') throw new Error('Invalid pin request.');
    return setSessionPinned(requireName(name), pinned);
  });

  handle('agent:set-session-archived', (_e, name: unknown, archived: unknown) => {
    if (typeof archived !== 'boolean') throw new Error('Invalid archive request.');
    return setSessionArchived(requireName(name), archived);
  });

  handle('agent:delete-session', (_e, name: unknown) => deleteSession(requireName(name)));

  handle('agent:search-sessions', (_e, query: unknown) => {
    if (typeof query !== 'string') throw new Error('Invalid search query.');
    return searchSessions(query);
  });

  handle('agent:rename-session', (_e, name: unknown, title: unknown) => {
    // The store bounds and normalises the title itself; here we only check its type.
    if (title !== null && typeof title !== 'string') throw new Error('Invalid rename request.');
    return renameSession(requireName(name), title as string | null);
  });

  handle('agent:switch-session', async (_e, name: unknown) => {
    return switchSession(requireName(name));
  });

  handle('agent:new-session', async (_e, mode?: AgentMode, options?: unknown) => {
    // A follow-up chat (suggested task, issue) stays in the folder the current chat uses.
    const keepWorkspace = !!options && typeof options === 'object' && (options as { keepWorkspace?: unknown }).keepWorkspace === true;
    return createSession(mode, undefined, { keepWorkspace });
  });

  handle(
    'agent:send-message',
    async (
      _e,
      text: unknown,
      attachmentInputs?: unknown,
      existingAttachments?: import('@flexcrew/core/types/attachment.js').MessageAttachment[],
      chat?: unknown
    ) => {
      if (typeof text !== 'string') throw new Error('Invalid message.');
      // Contents sent along with a message are untrusted like any pasted file: base64 only, never a path on this computer.
      const staged: StagedAttachmentInput[] | undefined = attachmentInputs === undefined || attachmentInputs === null ? undefined : parseStagedBlobs(attachmentInputs);
      // Already-staged attachments come from the renderer: they must belong to this chat's store.
      const sessionName = getCurrentState()?.sessionName;
      // Written for a chat that is not open any more: refused, never sent to the wrong chat.
      if (isStaleChat(requestedChat(chat), sessionName)) return { started: false, staleChat: true, state: getCurrentState() } satisfies SendMessageResult;
      const attachments = sessionName ? validateExistingAttachments(existingAttachments, sessionName) : undefined;
      // At the cap on working chats a message is not an error: the queue keeps it and offers it
      // again until a slot is free. A slash command never waits, so it still gets the explanation.
      if (isAtRunningCap() && !text.trimStart().startsWith('/')) return { started: false, waitingForSlot: true, state: getCurrentState() } satisfies SendMessageResult;
      const started = await sendUserMessage(text, staged?.length ? staged : undefined, attachments);
      return { started, state: getCurrentState() } satisfies SendMessageResult;
    }
  );

  handle('agent:interrupt', (_e, chat?: unknown) => {
    const named = requestedChat(chat);
    // Stop is addressed to a chat: when another one is open now, stop that one by name.
    if (isStaleChat(named, getCurrentState()?.sessionName) && named) interruptSession(named);
    else interruptAgent();
    return getCurrentState();
  });

  handle('agent:approve', (_e, id: unknown, choice: unknown) => {
    if (typeof id !== 'string' || (choice !== 'once' && choice !== 'always' && choice !== 'deny')) throw new Error('Invalid answer.');
    resolveApproval(id, choice);
  });

  handle('agent:qa-submit', (_e, id: string, answers: Record<string, string>) => {
    resolveQA(id, answers);
  });

  handle('agent:qa-cancel', (_e, id: string) => {
    cancelQA(id);
  });

  handle('agent:get-state', () => getCurrentState());

  handle('agent:list-commands', () => listSlashCommands());

  handle('agent:list-skills', () => listSkills());

  handle('agent:set-mode', async (_e, mode: AgentMode) => {
    return setAgentMode(mode);
  });

  // Changes pane: what the open chat changed, and rejecting one file's change.
  handle('review:changes', () => getSessionChanges());
  handle('review:revert-file', (_e, change: unknown, chat?: unknown) => { assertOpenChat(chat); return revertSessionFile(change); });

  // Per-chat Git worktrees (Code chats). The host validates everything and never deletes work unconfirmed.
  handle('worktree:enable', (_e, chat?: unknown) => { assertOpenChat(chat); return enableWorktree(); });
  handle('worktree:cleanup', (_e, name: unknown, confirmedLoss: unknown) => cleanupWorktree(name, confirmedLoss));

  // Chats working in the background: what the sidebar and the approvals inbox show.
  handle('agent:session-activity', () => getSessionActivity());
  handle('agent:stop-session', (_e, name: unknown) => interruptSession(requireName(name)));

  // Pull request of the open Code chat. Every call is the user's own click.
  handle('pr:status', () => pullRequests.status());
  handle('pr:suggest', () => pullRequests.suggest());
  handle('pr:draft', () => pullRequests.draft());
  handle('pr:create', (_e, input: unknown, chat?: unknown) => { assertOpenChat(chat); return pullRequests.create(input); });
  handle('pr:set-host-kind', (_e, host: unknown, kind: unknown) => pullRequests.setHostKind(host, kind));
  // A host without a command-line sign-in (Bitbucket Cloud) takes an access token the user pastes; it is never returned.
  handle('pr:token-save', (_e, kind: unknown, host: unknown, token: unknown) => { gitHostTokens.set(parseTokenKind(kind), host, token); return pullRequests.status(); });
  handle('pr:token-forget', (_e, kind: unknown, host: unknown) => { gitHostTokens.forget(parseTokenKind(kind), host); return pullRequests.status(); });
  handle('pr:merge-when-ready', (_e, chat?: unknown) => { assertOpenChat(chat); return pullRequests.mergeWhenReady(); });
  handle('pr:set-auto-fix', (_e, on: unknown, chat?: unknown) => { assertOpenChat(chat); return pullRequests.setAutoFix(on); });

  // Triggered runs: the options of a schedule (for its form) and a manual look at the event triggers.
  handle('schedule:automation', (_e, taskId: unknown) => getScheduleAutomation(taskId));
  handle('schedule:poll-triggers', () => pollScheduleTriggers());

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

  // Another chat shown beside the open one: read only.
  handle('chat-view:list', () => listChatViews());
  handle('chat-view:read', (_e, name: unknown) => readChatView(name));

  // A Code chat shown beside the open one, with its own composer. Every call names the chat it is for.
  handle('beside:open', (_e, name: unknown) => openBesideChat(name));
  handle('beside:close', () => closeBesideChat());
  handle('beside:state', (_e, name: unknown) => getBesideState(name));
  handle('beside:send', async (_e, name: unknown, text: unknown, attachments?: unknown) => ({ started: await sendBesideMessage(name, text, attachments), state: getBesideState(name) }));
  handle('beside:interrupt', (_e, name: unknown) => interruptBesideChat(name));
  handle('beside:approve', (_e, name: unknown, id: unknown, choice: unknown) => resolveBesideApproval(name, id, choice));

  // A chat in its own window. The main window opens it; the window itself acts only on the chat it is
  // bound to (`chat-window:*`, scope `chat-window`: the page never names a chat).
  handle('chat-window:open', (_e, name: unknown) => openChatWindow(name));
  handle('chat-window:state', e => getChatWindowState(e.sender));
  handle('chat-window:send', (e, text: unknown, attachments?: unknown) => sendChatWindowMessage(e.sender, text, attachments));
  handle('chat-window:stage', (e, blobs: unknown) => stageChatWindowFiles(e.sender, blobs));
  handle('chat-window:interrupt', e => interruptChatWindow(e.sender));
  handle('chat-window:approve', (e, id: unknown, choice: unknown) => resolveChatWindowApproval(e.sender, id, choice));
  handle('chat-window:open-in-app', e => openChatWindowInApp(e.sender));

  // Start from an issue (open Code chat). The issue text is only placed in the composer.
  handle('issues:availability', () => issues.availability());
  handle('issues:list', () => issues.list());
  handle('issues:start', async (_e, number: unknown) => ({ ...(await issues.start(number)), state: getCurrentState() }));

  // Messages from other chats. Both act only on the chat that is open.
  handle('session-notes:dismiss', (_e, noteId: unknown) => dismissSessionNote(noteId));
  handle('session-notes:set-blocked', (_e, blocked: unknown) => setSessionNotesBlocked(blocked));

  // A chat held at a spending limit. Both act only on the chat that is open.
  handle('agent:budget-resume', (_e, chat?: unknown) => { assertOpenChat(chat); return resumeBudget(); });
  handle('agent:budget-raise', (event, chat?: unknown) => {
    assertOpenChat(chat);
    const state = raiseBudgetLimit();
    event.sender.send('settings:changed');
    return state;
  });

  handle('agent:set-permission-mode', async (_e, mode: PermissionMode, chat?: unknown) => {
    assertOpenChat(chat);
    return setPermissionMode(mode);
  });
}
