import { MessageSquare } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChatTranscript, EmptyState, InlineError, MessageBranchingProvider, PageHeader, Skeleton } from '@flexcrew/ui';
import { Composer } from '../components/chat/Composer.js';
import { ModelPicker } from '../components/chat/ModelPicker.js';
import { useChatPage } from '../hooks/useChatPage.js';

/** A conversation, or the empty "new chat" screen when there is no chat id yet. */
export function ChatPage() {
  const page = useChatPage();
  const { session, choice, workspace, attachments } = page;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        variant="pane"
        icon={MessageSquare}
        title={page.title}
        subtitle={session.chat?.workspaceId ? 'Workspace attached' : undefined}
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-2">
        <select aria-label="Workspace" value={workspace.value} onChange={(event) => workspace.onChange(event.target.value)}
          className="max-w-full rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand">
          <option value="">No workspace</option>
          {page.workspaces.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>
        <ModelPicker choice={choice} />
      </div>

      <div ref={page.scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {session.loading ? <div className="mx-auto w-full max-w-4xl p-6"><Skeleton /></div> : page.empty ? (
          <EmptyState
            icon={MessageSquare}
            title={page.noModel ? 'Connect a model to begin' : 'How can I help?'}
            hint={page.noModel ? 'FlexCrew uses your own API key. Nothing is sent until you add one.' : 'Ask anything, or attach a workspace so I can read and change your files.'}
            action={page.noModel ? <Link to="/settings" className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-brand-on no-underline hover:bg-brand-hover">Add an API key</Link> : undefined}
          />
        ) : (
          <MessageBranchingProvider value={page.branching}>
          <ChatTranscript
            model={choice.model ?? undefined}
            messages={session.messages}
            streamText={session.streamText}
            processing={session.processing}
            status={session.status}
            error={null}
            onRetry={page.onRetry}
            timerKey={page.timerKey}
          />
          </MessageBranchingProvider>
        )}
      </div>

      {session.error && <div className="mx-auto w-full max-w-4xl px-4 pb-2"><InlineError message={session.error} /></div>}
      <Composer
        processing={session.processing}
        blockedReason={page.blockedReason}
        attachments={attachments}
        queue={page.queue}
        onSend={page.onSend}
        onSendNow={page.onSendNow}
        onStop={page.queue.stop}
      />
    </div>
  );
}
