import type { IpcHandle } from './ipcTypes.js';
import { type IpcMainInvokeEvent } from 'electron';
import { parseChatName } from '../../shared/chatName.js';
import { agentReadiness } from '../agentReadiness.js';
import { parseStagedBlobs, validateExistingAttachments } from '../attachmentValidation.js';
import { pickFileFromEvent } from '../dialogUtils.js';
import {
  initAgent,
  listSessions,
  listChatPlaces,
  backfillChatPlaces,
  setChatGroup,
  nestChat,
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
  steerOpenChat,
  approvalSuggestion,
  approveReadOnlyAlways,
  cancelOpenChatWakeUp,
  withdrawOpenChatSteer,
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
  setResearch,
  resumeBudget, startNestedSessionFromCard, dismissSessionNote, setSessionNotesBlocked, getScheduleAutomation, pollScheduleTriggers,
  sweepIdleWorktrees,
  getSessionActivity,
  interruptSession,
  raiseBudgetLimit,
  sideChat,
  chatForks,
} from '../agentHost.js';
import type { StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import type { AgentMode, PermissionMode } from '@flexcrew/core/types/agent.js';
import type { SideChatRequest } from '../../shared/types/sideChat.js';
import type { SendMessageResult } from '../../shared/types/api.js';
import { MAX_EDIT_LENGTH } from '../../shared/limits.js';
import { isStaleChat, requestedChat, STALE_CHAT_MESSAGE } from './openChatGuard.js';

export function registerSessionIpcHandlers(
  handle: IpcHandle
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
  // Which project each chat belongs to (the renderer shows it, nothing is decided from it). Older
  // chats are given their project first, once; reading itself changes nothing.
  handle('chat-list:places', async () => { await backfillChatPlaces(); return listChatPlaces(); });
  // Grouping and nesting chats by hand. Names are checked here and against the chats that exist; the group name in core (`parseChatGroup`).
  handle('chat-list:set-group', (_e, name: unknown, group: unknown) => {
    if (group !== null && typeof group !== 'string') throw new Error('Invalid group name.');
    return setChatGroup(parseChatName(name, 'chat'), group);
  });
  handle('chat-list:nest', (_e, child: unknown, parent: unknown) =>
    nestChat(parseChatName(child, 'chat'), parent === null ? null : parseChatName(parent, 'parent chat')));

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

  // "Fork" on a reply. Only the open chat can be forked (the forker checks the name), and the cut
  // is named by one of your messages in it, never by text or a position the window made up.
  handle('chat:fork', (_e, chat: unknown, beforeMessageId?: unknown) => {
    const name = requireName(chat);
    const before = beforeMessageId === undefined || beforeMessageId === null ? undefined : requireId(beforeMessageId, 'message id');
    return chatForks.fork(name, before);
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
    const flags = (options && typeof options === 'object' ? options : {}) as { keepWorkspace?: unknown; incognito?: unknown };
    // Only an explicit true counts; the session module refuses kinds of chat that cannot be incognito.
    return createSession(mode, undefined, { keepWorkspace: flags.keepWorkspace === true, incognito: flags.incognito === true });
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

  // "Add to this turn": a waiting message joins the turn that is running. Bounded text and only
  // files already staged for that chat, and only for the chat that is open; false means the turn
  // cannot take it and the queue sends it as usual.
  handle('agent:steer', (_e, chat: unknown, id: unknown, text: unknown, existingAttachments?: unknown) => {
    if (typeof id !== 'string' || !id || id.length > 80 || typeof text !== 'string' || text.length > MAX_EDIT_LENGTH) throw new Error('Invalid message.');
    const attachments = existingAttachments === undefined || typeof chat !== 'string' ? undefined : validateExistingAttachments(existingAttachments, chat);
    if (!text.trim() && !attachments?.length) throw new Error('Invalid message.');
    return steerOpenChat(chat, id, text, attachments?.length ? attachments : undefined);
  });
  handle('agent:withdraw-steer', (_e, chat: unknown, id: unknown) => typeof id === 'string' && id.length <= 80 && withdrawOpenChatSteer(chat, id));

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

  // A read-only command the user keeps allowing: the approval can offer to always allow its family.
  // The window names only the approval; the host decides what is offered and what is saved.
  handle('agent:approval-suggestion', (_e, id: unknown) => (typeof id === 'string' && id.length <= 80 ? approvalSuggestion(id) : null));
  handle('agent:approve-read-only', (_e, id: unknown) => typeof id === 'string' && id.length <= 80 && approveReadOnlyAlways(id));

  handle('agent:qa-submit', (_e, id: string, answers: Record<string, string>) => {
    resolveQA(id, answers);
  });

  handle('agent:qa-cancel', (_e, id: string) => {
    cancelQA(id);
  });

  handle('agent:qa-pick-file', (event, title?: unknown) => {
    const safeTitle = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'Select file';
    return pickFileFromEvent(event, safeTitle);
  });

  handle('agent:get-state', () => getCurrentState());

  handle('agent:list-commands', () => listSlashCommands());

  handle('agent:list-skills', () => listSkills());

  handle('agent:set-mode', async (_e, mode: AgentMode) => {
    return setAgentMode(mode);
  });

  // Chats working in the background: what the sidebar and the approvals inbox show.
  handle('agent:session-activity', () => getSessionActivity());
  handle('agent:stop-session', (_e, name: unknown) => interruptSession(requireName(name)));

  // Triggered runs: the options of a schedule (for its form) and a manual look at the event triggers.
  handle('schedule:automation', (_e, taskId: unknown) => getScheduleAutomation(taskId));
  handle('schedule:poll-triggers', () => pollScheduleTriggers());

  // Messages from other chats. Both act only on the chat that is open.
  handle('session-notes:dismiss', (_e, noteId: unknown) => dismissSessionNote(noteId));
  handle('session-notes:set-blocked', (_e, blocked: unknown) => setSessionNotesBlocked(blocked));
  // A suggested task started as a nested chat by the user's click; it acts on the open chat, which the caller names.
  handle('nested-session:start', (_e, chat: unknown, task: unknown) => { assertOpenChat(chat); return startNestedSessionFromCard(task); });

  // A chat held at a spending limit. Both act only on the chat that is open.
  // The banner's Cancel for a wake-up the open chat's agent set. Refused for any other chat.
  handle('agent:cancel-wake-up', (_e, chat: unknown) => cancelOpenChatWakeUp(chat));
  handle('agent:budget-resume', (_e, chat?: unknown) => { assertOpenChat(chat); return resumeBudget(); });
  handle('agent:budget-raise', (event, chat?: unknown) => {
    assertOpenChat(chat);
    const state = raiseBudgetLimit();
    event.sender.send('settings:changed');
    return state;
  });

  // Research acts on the open chat, which the caller names, like the permission mode.
  handle('agent:set-research', (_e, chat: unknown, on: unknown) => { assertOpenChat(chat); return setResearch(on); });

  handle('agent:set-permission-mode', async (_e, mode: PermissionMode, chat?: unknown) => {
    assertOpenChat(chat);
    return setPermissionMode(mode);
  });
}
