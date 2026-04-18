import { SessionSidebar } from './components/SessionSidebar.js';
import { ChatHeader } from './components/ChatHeader.js';
import { ChatView } from './components/ChatView.js';
import { InputBar } from './components/InputBar.js';
import { ApprovalModal } from './components/ApprovalModal.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';

export function App() {
  const {
    state,
    sessions,
    processing,
    status,
    streamText,
    toolActivity,
    pendingApproval,
    error,
    ready,
    switchSession,
    newSession,
    sendMessage,
    interrupt,
    approve,
    pickProject,
  } = useDesktopAgent();

  if (!ready || !state) {
    return (
      <div className="flex h-full items-center justify-center bg-surface-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
          <p className="text-sm text-muted">Loading AgentBuild…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full bg-surface-950">
      <SessionSidebar
        sessions={sessions}
        activeSession={state.sessionName}
        projectRoot={state.projectRoot}
        onSelect={switchSession}
        onNew={newSession}
        onPickProject={pickProject}
      />

      <main className="flex min-w-0 flex-1 flex-col">
        <ChatHeader sessionName={state.sessionName} model={state.model} />
        <ChatView
          messages={state.messages}
          streamText={streamText}
          processing={processing}
          status={status}
          toolActivity={toolActivity}
          error={error}
        />
        <InputBar
          processing={processing}
          onSend={sendMessage}
          onInterrupt={interrupt}
        />
      </main>

      {pendingApproval && (
        <ApprovalModal approval={pendingApproval} onApprove={approve} />
      )}
    </div>
  );
}