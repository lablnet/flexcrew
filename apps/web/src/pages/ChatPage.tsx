import { useCallback, useState } from 'react';
import { Columns2, ListChecks, Code2, Download, Flag, MessageSquare, MessageSquareDashed, PanelRight, Phone, Sparkles, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChatTranscript, EmptyState, InlineError, MessageBranchingProvider, PageHeader, Skeleton } from '@flexcrew/ui';
import { latestAgentTodos } from '../lib/agentTodos.js';
import { CodeWorkspaceDock } from '../components/chat/CodeWorkspaceDock.js';
import { useWakeUp } from '../hooks/useWakeUp.js';
import { PendingInteractions } from '../components/chat/PendingInteractions.js';
import { BesideChatPanel } from '../components/chat/BesideChatPanel.js';
import { TimelineMenu } from '../components/chat/TimelineMenu.js';
import { ShareButton } from '../components/chat/ShareButton.js';
import { Composer } from '../components/chat/Composer.js';
import { ModelPicker } from '../components/chat/ModelPicker.js';
import { RaceDialog } from '../components/chat/RaceDialog.js';
import { SideChatPanel } from '../components/chat/SideChatPanel.js';
import { VoiceCallOverlay } from '../components/voice/VoiceCallOverlay.js';
import { useChatPage } from '../hooks/useChatPage.js';
import { useProviderKeys } from '../hooks/useProviderKeys.js';
import { useVoiceAssist } from '../hooks/useVoiceAssist.js';
import { useVoiceCall } from '../hooks/useVoiceCall.js';

/** A conversation, or the empty "new chat" screen when there is no chat id yet. */
export function ChatPage() {
  const page = useChatPage();
  const keys = useProviderKeys();
  const [sideChatOpen, setSideChatOpen] = useState(false);
  const [raceOpen, setRaceOpen] = useState(false);
  const [besideOpen, setBesideOpen] = useState(false);
  const { session, choice, workspace, attachments } = page;
  const reloadAfterSummary = useCallback(() => void session.reloadMessages(), [session.reloadMessages]);
  const voiceAssist = useVoiceAssist(choice.model, session.chat?.id, reloadAfterSummary);
  const voiceCall = useVoiceCall({ onCascadeSend: page.onSend, ...voiceAssist });
  const wakeUp = useWakeUp(session.chat?.id, session.processing);
  const HeaderIcon = page.mode === 'code' ? Code2 : page.mode === 'cowork' ? Sparkles : MessageSquare;
  const canShowDock = Boolean(workspace.value);

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <PageHeader
          variant="pane"
          icon={HeaderIcon}
          title={page.title}
          subtitle={`${page.mode[0].toUpperCase()}${page.mode.slice(1)} mode${session.chat?.workspaceId ? ' · Workspace attached' : ''}`}
          actions={
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void voiceCall.startCall(choice.model?.startsWith('openai:') ? 'openai-realtime' : 'cascade')}
                title="Start interactive voice call"
                aria-label="Start voice call"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white"
              >
                <Phone className="h-3.5 w-3.5 text-brand-lighter" />
                <span className="hidden sm:inline">Call</span>
              </button>
              <button
                type="button"
                onClick={() => setRaceOpen(true)}
                title="Race Mode: compare models side by side"
                aria-label="Race models"
                className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white"
              >
                <Flag className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Race</span>
              </button>
              <button
                type="button"
                onClick={() => setBesideOpen((open) => !open)}
                title="Show another chat beside this one"
                aria-label="Toggle chat beside"
                className={`hidden cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition lg:inline-flex ${
                  besideOpen ? 'border-brand/40 bg-brand/15 text-white' : 'border-white/10 bg-white/[0.04] text-subtle-light hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Beside</span>
              </button>
              <button
                type="button"
                onClick={() => setSideChatOpen((open) => !open)}
                title="Toggle Side Chat"
                aria-label="Toggle Side Chat"
                className={`hidden cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition lg:inline-flex ${
                  sideChatOpen ? 'border-brand/40 bg-brand/15 text-white' : 'border-white/10 bg-white/[0.04] text-subtle-light hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <MessageSquareDashed className="h-3.5 w-3.5" />
                <span>Side Chat</span>
              </button>
              <button type="button" onClick={page.togglePlanMode} aria-pressed={page.planMode}
                title="Plan mode: the agent investigates and proposes a plan without changing anything"
                className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition ${page.planMode ? 'border-brand/40 bg-brand/15 text-white' : 'border-white/10 bg-white/[0.04] text-subtle-light hover:bg-white/[0.08] hover:text-white'}`}>
                <ListChecks className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Plan</span>
              </button>
              <TimelineMenu messages={session.messages} onFork={(id) => void page.fork(id)} />
              {session.chat?.id && session.messages.length > 0 && <ShareButton chatId={session.chat.id} />}
              {session.messages.length > 0 && (
                <button
                  type="button"
                  onClick={page.exportMarkdown}
                  title="Export conversation as Markdown"
                  aria-label="Export Markdown"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-subtle-light hover:bg-white/[0.08] hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Export</span>
                </button>
              )}
              {canShowDock && (
                <button
                  type="button"
                  onClick={page.toggleDock}
                  title={page.dockOpen ? 'Hide workspace panel' : 'Show workspace files & terminal'}
                  aria-label={page.dockOpen ? 'Hide workspace panel' : 'Show workspace panel'}
                  className={`hidden cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-xs transition lg:inline-flex ${
                    page.dockOpen
                      ? 'border-brand/40 bg-brand/15 text-white'
                      : 'border-white/10 bg-white/[0.04] text-subtle-light hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <PanelRight className="h-3.5 w-3.5" />
                  <span>Workspace</span>
                </button>
              )}
            </div>
          }
        />

        <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.06] px-4 py-2">
          <select
            aria-label="Workspace"
            value={workspace.value}
            onChange={(event) => workspace.onChange(event.target.value)}
            className="max-w-full rounded-md border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand"
          >
            <option value="">No workspace</option>
            {page.workspaces.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
          <ModelPicker choice={choice} />
          {session.messages.length > 0 && (
            <span className="ml-auto text-2xs text-subtle-dim">
              {session.messages.length} msg{session.messages.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        <div ref={page.scroller} className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {session.loading ? <div className="mx-auto w-full max-w-4xl p-6"><Skeleton /></div> : page.empty ? (
            <EmptyState
              icon={HeaderIcon}
              title={page.noModel ? 'Connect a model to begin' : page.mode === 'code' ? 'Ready to code' : page.mode === 'cowork' ? 'Ready to collaborate' : 'How can I help?'}
              hint={page.noModel ? 'FlexCrew uses your own API key. Nothing is sent until you add one.' : 'Ask anything, type / for slash commands, or attach a workspace for files and terminal.'}
              action={page.noModel ? <Link to="/settings?section=providers" className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-brand-on no-underline hover:bg-brand-hover">Add an API key</Link> : undefined}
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

        <PendingInteractions items={session.interactions} onAnswer={(id, answer) => void session.answerInteraction(id, answer)} />

        {wakeUp.wakeUp && (
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 pb-2">
            <span role="status" className="min-w-0 truncate rounded-lg border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-subtle-light" title={wakeUp.wakeUp.note}>
              Waking at {new Date(wakeUp.wakeUp.dueAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}: {wakeUp.wakeUp.note}
            </span>
            <button type="button" onClick={() => void wakeUp.cancel()} className="shrink-0 cursor-pointer rounded-md border border-white/10 bg-white/5 px-2 py-1 text-2xs text-white hover:bg-white/10">Cancel</button>
          </div>
        )}

        {page.notice && (
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-2 px-4 pb-2">
            <span role="status" className="rounded-lg border border-brand/30 bg-brand/10 px-3 py-1.5 text-xs text-white">
              {page.notice}
            </span>
            <button type="button" onClick={page.clearNotice} aria-label="Dismiss notice" className="cursor-pointer border-0 bg-transparent p-1 text-subtle hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {session.error && <div className="mx-auto w-full max-w-4xl px-4 pb-2"><InlineError message={session.error} /></div>}
        <Composer
          processing={session.processing}
          blockedReason={page.blockedReason}
          attachments={attachments}
          skills={page.skills}
          queue={page.queue}
          onSend={page.onSend}
          onSendNow={page.onSendNow}
          onStop={page.queue.stop}
          onSteer={session.steer}
        />
      </div>

      {sideChatOpen && (
        <SideChatPanel
          model={choice.model}
          onSendToMain={(text) => { page.onSend(text); setSideChatOpen(false); }}
          onClose={() => setSideChatOpen(false)}
        />
      )}
      {besideOpen && !sideChatOpen && <BesideChatPanel chats={page.chats} currentId={session.chat?.id} onClose={() => setBesideOpen(false)} />}
      {canShowDock && page.dockOpen && !sideChatOpen && !besideOpen && (
        <CodeWorkspaceDock workspaceId={workspace.value} onClose={page.toggleDock} onReview={page.onSend} agentTodos={latestAgentTodos(session.messages)} />
      )}
      <RaceDialog
        open={raceOpen}
        keys={keys.keys}
        onClose={() => setRaceOpen(false)}
        onPickWinner={(prompt, winner) => { page.onSend(`Based on this comparison for "${prompt}", continue from:\n\n${winner}`); }}
      />
      <VoiceCallOverlay call={voiceCall} />
    </div>
  );
}
