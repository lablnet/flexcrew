import { useState, useEffect, useCallback } from 'react';
import { SidebarLayout } from '@lablnet/ui';
import { SessionSidebar } from './components/SessionSidebar.js';
import { ChatHeader } from './components/ChatHeader.js';
import { ChatView } from './components/ChatView.js';
import { InputBar } from './components/InputBar.js';
import { SubagentPanel } from './components/SubagentPanel.js';
import { ApprovalModal } from './components/ApprovalModal.js';
import { QAModal } from './components/QAModal.js';
import { RightSidebar } from './components/RightSidebar.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';

export function App() {
  const {
    state,
    sessions,
    displayMessages,
    processing,
    status,
    streamText,
    pendingApproval,
    pendingQA,
    error,
    ready,
    commands,
    switchSession,
    newSession,
    sendMessage,
    interrupt,
    approve,
    submitQA,
    cancelQA,
    pickProject,
    setMode,
    connectFolders,
    selectCoworkProject,
    createCoworkProject,
  } = useDesktopAgent();

  const [activeTab, setActiveTab] = useState<'chat' | 'cowork' | 'code'>('cowork');

  // Handle Tab switches from sidebar
  const handleTabChange = useCallback((tab: 'chat' | 'cowork' | 'code') => {
    setActiveTab(tab);
    if (tab === 'cowork') {
      setMode('cowork');
    } else {
      setMode('build');
    }
  }, [setMode]);

  // Keep state sync in case backend mode changes
  useEffect(() => {
    if (state?.agentMode) {
      if (state.agentMode === 'cowork') {
        setActiveTab('cowork');
      } else if (activeTab === 'cowork') {
        setActiveTab('code');
      }
    }
  }, [state?.agentMode]);

  if (!ready || !state) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading AgentBuild…</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <SidebarLayout className="h-full min-h-0 overflow-hidden">
        <SessionSidebar
          sessions={sessions}
          activeSession={state.sessionName}
          projectRoot={state.projectRoot}
          onSelect={switchSession}
          onNew={newSession}
          onPickProject={pickProject}
          coworkProjects={state.coworkProjects}
          coworkProjectId={state.coworkProjectId}
          agentMode={state.agentMode}
          deliverables={state.deliverables}
          onSelectCoworkProject={selectCoworkProject}
          onCreateCoworkProject={createCoworkProject}
          activeTab={activeTab}
          onTabChange={handleTabChange}
        />

        <main className="chat-main flex min-h-0 min-w-0 flex-1 flex-col">
          <ChatHeader
            sessionName={state.sessionName}
            model={state.model}
            contextUsage={state.contextUsage}
            agentMode={state.agentMode}
            projectRoot={state.projectRoot}
            connectedDirs={state.connectedDirs}
            coworkProjectName={
              state.coworkProjects.find((p) => p.id === state.coworkProjectId)?.name
            }
            vmStatus={state.vmStatus}
            onModeChange={setMode}
            onConnectFolders={connectFolders}
          />
          {activeTab !== 'chat' && <SubagentPanel subagents={state.subagents} />}
          <ChatView
            agentMode={state.agentMode}
            activeTab={activeTab}
            messages={displayMessages}
            streamText={streamText}
            processing={processing}
            status={status}
            error={error}
            onSend={sendMessage}
          />
          <InputBar
            agentMode={state.agentMode}
            activeTab={activeTab}
            processing={processing}
            commands={commands}
            onSend={sendMessage}
            onInterrupt={interrupt}
          />
        </main>

        {activeTab === 'cowork' && displayMessages.length > 0 && (
          <RightSidebar />
        )}
      </SidebarLayout>

      {pendingApproval && (
        <ApprovalModal approval={pendingApproval} onApprove={approve} />
      )}

      {pendingQA && (
        <QAModal qa={pendingQA} onSubmit={submitQA} onCancel={cancelQA} />
      )}
    </>
  );
}