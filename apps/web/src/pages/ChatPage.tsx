import { MessageSquare } from 'lucide-react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { ChatTranscript, EmptyState, InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { Composer } from '../components/chat/Composer.js';
import { ModelPicker } from '../components/chat/ModelPicker.js';
import type { ShellContext } from '../components/layout/AppShell.js';
import { useApi } from '../hooks/useApi.js';
import { useChatSession } from '../hooks/useChatSession.js';
import { useLoader } from '../hooks/useAsync.js';
import { useModelChoice } from '../hooks/useModelChoice.js';
import { useProviderKeys } from '../hooks/useProviderKeys.js';
import { useStickToBottom } from '../hooks/useStickToBottom.js';
import { useWorkspaceChoice } from '../hooks/useWorkspaceChoice.js';

/** A conversation, or the empty "new chat" screen when there is no chat id yet. */
export function ChatPage() {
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
  const choice = useModelChoice(keys.keys, session.chat?.model);
  const workspace = useWorkspaceChoice(session.chat, workspaces.data ?? [], chatId, (id) => void api.updateChat(chatId!, { workspaceId: id }).then(() => session.refreshChat()));
  const scroller = useStickToBottom<HTMLDivElement>(`${session.messages.length}:${session.streamText.length}`);

  const noModel = !keys.loading && choice.model === null;
  const blocked = noModel ? 'Add an API key in Settings to start chatting' : choice.model && !choice.complete ? 'Enter a model name above to start chatting' : null;
  const empty = session.messages.length === 0 && !session.processing;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        icon={MessageSquare}
        title={chatList.chats.find((entry) => entry.id === chatId)?.title ?? session.chat?.title ?? 'New chat'}
        subtitle={session.chat?.workspaceId ? 'Workspace attached' : undefined}
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-2">
        <select aria-label="Workspace" value={workspace.value} onChange={(event) => workspace.onChange(event.target.value)}
          className="max-w-full rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand">
          <option value="">No workspace</option>
          {(workspaces.data ?? []).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <ModelPicker choice={choice} />
      </div>

      <div ref={scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {session.loading ? <div className="mx-auto w-full max-w-4xl p-6"><Skeleton /></div> : empty ? (
          <EmptyState
            icon={MessageSquare}
            title={noModel ? 'Connect a model to begin' : 'How can I help?'}
            hint={noModel ? 'FlexCrew uses your own API key. Nothing is sent until you add one.' : 'Ask anything, or attach a workspace so I can read and change your files.'}
            action={noModel ? <Link to="/settings" className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-brand-on no-underline hover:bg-brand-hover">Add an API key</Link> : undefined}
          />
        ) : (
          <ChatTranscript
            model={choice.model ?? undefined}
            messages={session.messages}
            streamText={session.streamText}
            processing={session.processing}
            status={session.status}
            error={null}
            // Retry re-asks the same prompt as a new message (web has no edited-message versions yet).
            onRetry={choice.model && choice.complete ? (prompt) => void session.send(prompt, { model: choice.model!, workspaceId: workspace.value || null }) : undefined}
          />
        )}
      </div>

      {session.error && <div className="mx-auto w-full max-w-4xl px-4 pb-2"><InlineError message={session.error} /></div>}
      <Composer
        processing={session.processing}
        blockedReason={blocked}
        onSend={(text) => { if (choice.model && choice.complete) void session.send(text, { model: choice.model, workspaceId: workspace.value || null }); }}
        onStop={() => void session.cancel()}
      />
    </div>
  );
}
