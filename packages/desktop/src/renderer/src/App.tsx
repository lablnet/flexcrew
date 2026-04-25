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
import { ProjectsPage } from './components/ProjectsPage.js';
import { SchedulePage } from './components/SchedulePage.js';
import { ScheduleDialog } from './components/ScheduleDialog.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';
import type { CoworkNavView } from '../../shared/types/workspace.js';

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
    setMode,
    connectFolders,
    pickCoworkFolder,
    selectCoworkProject,
    createCoworkProject,
    updateCoworkProject,
    deleteCoworkProject,
    importCoworkFromChat,
    setPermissionMode,
    saveSchedule,
    deleteSchedule,
  } = useDesktopAgent();

  const [activeTab, setActiveTab] = useState<'chat' | 'cowork' | 'code'>('cowork');
  const [coworkNavView, setCoworkNavView] = useState<CoworkNavView>('chat');
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);

  const handleTabChange = useCallback((tab: 'chat' | 'cowork' | 'code') => {
    setActiveTab(tab);
    setCoworkNavView('chat');
    if (tab === 'cowork') {
      setMode('cowork');
    } else if (tab === 'chat') {
      setMode('chat');
    } else {
      setMode('build');
    }
  }, [setMode]);

  useEffect(() => {
    if (!state?.agentMode) return;
    if (state.agentMode === 'cowork') {
      setActiveTab('cowork');
    } else if (state.agentMode === 'chat') {
      setActiveTab('chat');
      setCoworkNavView('chat');
    } else if (state.agentMode === 'build') {
      setActiveTab('code');
      setCoworkNavView('chat');
    }
  }, [state?.agentMode]);

  const navigateCowork = useCallback((view: CoworkNavView) => {
    if (activeTab !== 'cowork') {
      setActiveTab('cowork');
      void setMode('cowork');
    }
    setCoworkNavView(view);
    if (view === 'schedule') {
      setScheduleDialogOpen(false);
    }
  }, [activeTab, setMode]);

  const goToCoworkChat = useCallback(() => {
    setCoworkNavView('chat');
  }, []);

  const handleNewSession = useCallback(() => {
    goToCoworkChat();
    void newSession();
  }, [goToCoworkChat, newSession]);

  const handleCreateScratch = useCallback((name: string, instructions: string) => {
    void createCoworkProject(name, { instructions, source: 'scratch' });
    goToCoworkChat();
  }, [createCoworkProject, goToCoworkChat]);

  const handleCreateScheduleWithAgent = useCallback(() => {
    const projectName = state?.coworkProjects.find((p) => p.id === state.coworkProjectId)?.name ?? 'this project';
    setScheduleDialogOpen(false);
    goToCoworkChat();
    void sendMessage(
      `Help me create a scheduled task for Cowork project "${projectName}". Ask what frequency and instruction I want, then save it.`
    );
  }, [sendMessage, state?.coworkProjectId, state?.coworkProjects, goToCoworkChat]);

  const handleSaveSchedule = useCallback((input: Parameters<typeof saveSchedule>[0]) => {
    void saveSchedule(input);
    setScheduleDialogOpen(false);
  }, [saveSchedule]);

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading AgentBuild…</p>
        </div>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="flex h-full items-center justify-center bg-background p-6">
        <div className="max-w-md text-center">
          <p className="text-sm font-medium text-red-400">Failed to start AgentBuild</p>
          <p className="mt-2 text-xs text-muted-foreground">{error ?? 'Agent did not initialize.'}</p>
        </div>
      </div>
    );
  }

  const activeProject = state.coworkProjects.find((p) => p.id === state.coworkProjectId);
  const isDedicatedPage = activeTab === 'cowork' && coworkNavView !== 'chat';

  const schedulePanelProps = {
    schedules: state.schedules ?? [],
    projects: state.coworkProjects,
    activeProjectId: state.coworkProjectId,
    projectRoot: state.projectRoot,
    coworkWorkspaceFolder: state.coworkWorkspaceFolder,
    permissionMode: state.permissionMode,
    onDelete: deleteSchedule,
    onPickFolder: pickCoworkFolder,
    onSetPermissionMode: setPermissionMode,
    onCreateWithAgent: handleCreateScheduleWithAgent,
  };

  return (
    <>
      <SidebarLayout className="h-full min-h-0 overflow-hidden">
        <SessionSidebar
          sessions={sessions}
          activeSession={state.sessionName}
          projectRoot={state.projectRoot}
          onSelect={(name) => { goToCoworkChat(); void switchSession(name); }}
          onNew={handleNewSession}
          onNavigateCowork={navigateCowork}
          coworkNavView={activeTab === 'cowork' ? coworkNavView : 'chat'}
          coworkProjects={state.coworkProjects}
          coworkProjectId={state.coworkProjectId}
          agentMode={state.agentMode}
          deliverables={state.deliverables}
          schedulesCount={state.schedules?.length ?? 0}
          onSelectCoworkProject={selectCoworkProject}
          onCreateCoworkProject={() => navigateCowork('projects')}
          activeTab={activeTab}
          onTabChange={handleTabChange}
        />

        <div className="flex flex-1 min-w-0 min-h-0">
          <main className="chat-main flex min-h-0 min-w-0 flex-1 flex-col">
            {!isDedicatedPage && (
              <ChatHeader
                sessionName={state.sessionName}
                model={state.model}
                contextUsage={state.contextUsage}
                agentMode={state.agentMode}
                projectRoot={state.projectRoot}
                connectedDirs={state.connectedDirs}
                coworkProjectName={activeProject?.name}
                vmStatus={state.vmStatus}
                onModeChange={setMode}
                onConnectFolders={connectFolders}
              />
            )}

            {activeTab === 'cowork' && coworkNavView === 'projects' && (
              <ProjectsPage
                projects={state.coworkProjects}
                activeProjectId={state.coworkProjectId}
                onBack={goToCoworkChat}
                onSelect={selectCoworkProject}
                onCreateScratch={handleCreateScratch}
                onImportFromChat={() => { void importCoworkFromChat(); goToCoworkChat(); }}
                onUseExistingFolder={() => void pickCoworkFolder()}
                onUpdate={updateCoworkProject}
                onDelete={deleteCoworkProject}
              />
            )}

            {activeTab === 'cowork' && coworkNavView === 'schedule' && (
              <SchedulePage
                {...schedulePanelProps}
                onBack={goToCoworkChat}
                onSave={handleSaveSchedule}
              />
            )}

            {!isDedicatedPage && (
              <>
                {activeTab !== 'chat' && <SubagentPanel subagents={state.subagents} />}
                <ChatView
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  coworkWorkspaceFolder={
                    activeTab === 'cowork'
                      ? (state.coworkWorkspaceFolder ?? state.projectRoot)
                      : undefined
                  }
                  messages={displayMessages}
                  streamText={streamText}
                  processing={processing}
                  status={status}
                  error={error}
                  onSend={sendMessage}
                  onPickCoworkFolder={pickCoworkFolder}
                  onCreateCoworkProject={() => navigateCowork('projects')}
                />
                <InputBar
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  processing={processing}
                  commands={commands}
                  onSend={sendMessage}
                  onInterrupt={interrupt}
                />
              </>
            )}
          </main>

          {activeTab === 'cowork' && (
            <RightSidebar
              activeProject={activeProject}
              schedules={state.schedules ?? []}
              workspaceFiles={state.workspaceFiles ?? []}
              contextFiles={state.contextFiles ?? []}
              onOpenScheduleDialog={() => setScheduleDialogOpen(true)}
              onOpenSchedulePage={() => navigateCowork('schedule')}
            />
          )}
        </div>
      </SidebarLayout>

      <ScheduleDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        {...schedulePanelProps}
        onSave={handleSaveSchedule}
      />

      {pendingApproval && (
        <ApprovalModal approval={pendingApproval} onApprove={approve} />
      )}

      {pendingQA && (
        <QAModal qa={pendingQA} onSubmit={submitQA} onCancel={cancelQA} />
      )}
    </>
  );
}