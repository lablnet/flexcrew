import { useMemo } from 'react';
import { useNavigate, useOutletContext, useParams } from 'react-router-dom';
import type { MessageBranchingApi } from '@flexcrew/ui';
import type { ShellContext } from '../components/layout/AppShell.js';
import { useApi } from './useApi.js';
import { useLoader } from './useAsync.js';
import { useAttachments } from './useAttachments.js';
import { useChatSession } from './useChatSession.js';
import { useModelChoice } from './useModelChoice.js';
import { useProviderKeys } from './useProviderKeys.js';
import { useStickToBottom } from './useStickToBottom.js';
import { useWorkspaceChoice } from './useWorkspaceChoice.js';

/** Everything the chat page shows or does, so the page itself stays presentational. */
export function useChatPage() {
  const { chatId } = useParams();
  const navigate = useNavigate();
  const { chatList } = useOutletContext<ShellContext>();
  const api = useApi();

  const keys = useProviderKeys();
  const workspaces = useLoader(() => api.listWorkspaces(), [api]);
  const session = useChatSession({
    chatId,
    onTitle: chatList.setTitleLocal,
    onChanged: () => void chatList.refresh(),
    onCreated: (id) => navigate(`/c/${id}`, { replace: true }),
  });
  const attachments = useAttachments();
  const choice = useModelChoice(keys.keys, session.chat?.model);
  const workspace = useWorkspaceChoice(session.chat, workspaces.data ?? [], chatId, (id) => void api.updateChat(chatId!, { workspaceId: id }).then(() => session.refreshChat()));
  const scroller = useStickToBottom<HTMLDivElement>(`${session.messages.length}:${session.streamText.length}`);

  // Editing a sent message and flipping between its versions (the same controls the desktop app offers).
  const branching = useMemo<MessageBranchingApi>(() => ({
    busy: session.processing,
    edit: (messageId, text) => session.edit(messageId, text, choice.complete ? choice.model : null),
    switchVersion: session.switchVersion,
  }), [session.processing, session.edit, session.switchVersion, choice.model, choice.complete]);

  const noModel = !keys.loading && choice.model === null;
  const blockedReason = noModel ? 'Add an API key in Settings to start chatting'
    : choice.model && !choice.complete ? 'Enter a model name above to start chatting' : null;
  const sendable = choice.model !== null && choice.complete;

  const send = async (text: string, attachmentIds: string[] = []): Promise<void> => {
    if (!choice.model || !choice.complete) return;
    const id = await session.send(text, { model: choice.model, workspaceId: workspace.value || null, attachmentIds });
    // Keep the files in the composer if the message could not be sent, so the user does not have to attach them again.
    if (id && attachmentIds.length) attachments.clear();
  };

  return {
    title: chatList.chats.find((entry) => entry.id === chatId)?.title ?? session.chat?.title ?? 'New chat',
    session, choice, workspace, workspaces: workspaces.data ?? [], attachments, branching, scroller,
    noModel, blockedReason,
    empty: session.messages.length === 0 && !session.processing,
    onSend: (text: string) => send(text, attachments.readyIds),
    // Retry re-asks the same prompt; with versions available the transcript sends it as an edit instead.
    onRetry: sendable ? (prompt: string) => void send(prompt) : undefined,
  };
}
