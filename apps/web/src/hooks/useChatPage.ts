import { useCallback, useMemo, useState } from 'react';
import { errorMessage } from './useAsync.js';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { rekeyTurnTimer, useMessageQueue, usePersistedFlag, useTheme, type MessageBranchingApi, type QueuedMessage, type SendOutcome } from '@flexcrew/ui';
import type { ShellContext } from '../components/layout/AppShell.js';
import { exportChatMarkdown } from '../lib/exportChat.js';
import { expandSkillMentions } from '../lib/skillExpansion.js';
import { parseSlashCommand, WEB_SLASH_COMMANDS } from '../lib/slashCommands.js';
import { useApi } from './useApi.js';
import { useLoader } from './useAsync.js';
import { useAttachments } from './useAttachments.js';
import { useChatSession } from './useChatSession.js';
import { useModelChoice } from './useModelChoice.js';
import { useProviderKeys } from './useProviderKeys.js';
import { useStickToBottom } from './useStickToBottom.js';
import { useWorkspaceChoice } from './useWorkspaceChoice.js';

/** Queue key for a chat that has no id yet; its waiting messages move to the real id once it is created. */
const NEW_CHAT = 'new';

/** Everything the chat page shows or does, so the page itself stays presentational. */
export function useChatPage() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const { chatList, mode, setMode } = useOutletContext<ShellContext>();
  const theme = useTheme();
  const api = useApi();

  const [notice, setNotice] = useState<string | null>(null);
  const [dockOpen, setDockOpen] = usePersistedFlag('flexcrew.web.codeDock.open', true);

  const keys = useProviderKeys();
  const workspaces = useLoader(() => api.listWorkspaces(), [api]);
  const skills = useLoader(() => api.listSkills().catch(() => []), [api]);
  const session = useChatSession({
    chatId,
    onTitle: chatList.setTitleLocal,
    onChanged: () => void chatList.refresh(),
    onCreated: (id) => { queue.rekey(NEW_CHAT, id); rekeyTurnTimer(NEW_CHAT, id); navigate(`/c/${id}`, { replace: true }); },
  });
  const [planMode, setPlanMode] = useState(false);
  const attachments = useAttachments();
  const choice = useModelChoice(keys.keys, session.chat?.model);
  const workspace = useWorkspaceChoice(session.chat, workspaces.data ?? [], chatId, (id) => void api.updateChat(chatId!, { workspaceId: id }).then(() => session.refreshChat()));
  const scroller = useStickToBottom<HTMLDivElement>(`${session.messages.length}:${session.streamText.length}`);

  const title = chatList.chats.find((entry) => entry.id === chatId)?.title ?? session.chat?.title ?? 'New chat';

  // Editing a sent message and flipping between its versions (the same controls the desktop app offers).
  const branching = useMemo<MessageBranchingApi>(() => ({
    busy: session.processing,
    edit: (messageId, text) => session.edit(messageId, text, choice.complete ? choice.model : null),
    switchVersion: session.switchVersion,
  }), [session.processing, session.edit, session.switchVersion, choice.model, choice.complete]);

  const noModel = !keys.loading && choice.model === null;
  const onDesktop = !!(chatList.chats.find((entry) => entry.id === chatId)?.leaseOwner ?? session.chat?.leaseOwner);
  const blockedReason = noModel ? 'Add an API key in Settings to start chatting'
    : choice.model && !choice.complete ? 'Enter a model name above to start chatting'
    : onDesktop ? 'This chat is open on your desktop. It frees up when the desktop finishes.' : null;
  const sendable = choice.model !== null && choice.complete;

  /** Hands one message to the server, with the model and workspace chosen at that moment. */
  const dispatch = async (message: QueuedMessage<string>): Promise<SendOutcome> => {
    if (!choice.model || !choice.complete) return 'not-started';
    const expanded = expandSkillMentions(message.text, skills.data ?? []);
    const id = await session.send(expanded, { model: choice.model, workspaceId: workspace.value || null, attachmentIds: [...message.attachments], mode, plan: planMode });
    return id ? 'started' : 'not-started';
  };

  // Messages sent while a reply is being written wait here and go out in order.
  const queue = useMessageQueue<string>({
    chatId: chatId ?? NEW_CHAT,
    processing: session.processing,
    blocked: !sendable || session.loading,
    error: session.error,
    send: dispatch,
    interrupt: session.cancel,
  });

  const handleSlashCommand = useCallback((text: string): boolean => {
    const parsed = parseSlashCommand(text);
    if (!parsed) return false;
    setNotice(null);
    switch (parsed.name) {
      case 'new':
        navigate('/');
        return true;
      case 'compact':
        if (!chatId || session.messages.length === 0) {
          setNotice('Nothing to compact yet.');
          return true;
        }
        setNotice('Compacting conversation…');
        void api.compactChat(chatId, choice.model ?? undefined)
          .then(() => session.reloadMessages())
          .then(() => setNotice('Compacted: later replies use the summary instead of the earlier messages.'))
          .catch((error) => setNotice(error instanceof Error ? error.message : 'Could not compact conversation.'));
        return true;
      case 'export':
        exportChatMarkdown(title, session.messages);
        setNotice('Downloaded conversation as Markdown.');
        return true;
      case 'mode':
        if (parsed.args === 'chat' || parsed.args === 'code' || parsed.args === 'cowork') {
          setMode(parsed.args);
          setNotice(`Switched mode to ${parsed.args}.`);
        } else {
          setNotice('Usage: /mode <chat|code|cowork>');
        }
        return true;
      case 'theme':
        if (parsed.args === 'dark' || parsed.args === 'light' || parsed.args === 'system') {
          theme.setPreference(parsed.args);
          setNotice(`Theme set to ${parsed.args}.`);
        } else {
          setNotice('Usage: /theme <dark|light|system>');
        }
        return true;
      case 'settings':
        navigate(parsed.args ? `/settings?section=${encodeURIComponent(parsed.args)}` : '/settings');
        return true;
      case 'help':
        setNotice(WEB_SLASH_COMMANDS.map((c) => `/${c.name}`).join(' · ') + ' — Press ⌘K for command palette.');
        return true;
      default:
        return false;
    }
  }, [api, chatId, choice.model, navigate, session, setMode, theme, title]);

  /** Sends or queues the draft with the uploaded files; slash commands execute immediately. */
  const submitWith = (accept: (text: string, attachments: readonly string[]) => boolean) => (text: string): boolean => {
    if (handleSlashCommand(text)) return true;
    setNotice(null);
    const accepted = accept(text, attachments.readyIds);
    if (accepted) attachments.clear();
    return accepted;
  };

  const exportMarkdown = useCallback(() => {
    exportChatMarkdown(title, session.messages);
  }, [title, session.messages]);

  return {
    title,
    mode,
    chats: chatList.chats,
    fork: async (messageId: string) => {
      if (!chatId) return;
      try { const forked = await api.forkChat(chatId, messageId); await chatList.refresh(); navigate(`/c/${forked.id}`); }
      catch (error) { setNotice(errorMessage(error)); }
    },
    planMode,
    togglePlanMode: () => setPlanMode((on) => !on),
    skills: (skills.data ?? []).filter((s) => s.enabled),
    notice,
    clearNotice: () => setNotice(null),
    dockOpen,
    toggleDock: () => setDockOpen(!dockOpen),
    exportMarkdown,
    timerKey: chatId ?? NEW_CHAT,
    session, choice, workspace, workspaces: workspaces.data ?? [], attachments, branching, scroller, queue,
    noModel, blockedReason,
    empty: session.messages.length === 0 && !session.processing,
    onSend: submitWith(queue.submit),
    onSendNow: submitWith(queue.sendNow),
    // Retry re-asks the same prompt; with versions available the transcript sends it as an edit instead.
    onRetry: sendable ? (prompt: string) => { queue.submit(prompt); } : undefined,
  };
}
