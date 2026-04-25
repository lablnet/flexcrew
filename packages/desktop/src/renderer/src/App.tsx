import { useState, useEffect, useCallback, useRef } from 'react';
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
import { sessionModeForName } from '@agentbuild/core/utils/sessionNames.js';
import type { MainView } from '../../shared/types/workspace.js';

type AgentTab = 'chat' | 'cowork' | 'code';

function isAgentTab(view: MainView): view is AgentTab {
  return view === 'chat' || view === 'cowork' || view === 'code';
}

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
    setPermissionMode,
    saveSchedule,
    deleteSchedule,
    runSchedule,
  } = useDesktopAgent();

  const [mainView, setMainView] = useState<MainView>('cowork');
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const mainViewRef = useRef(mainView);
  mainViewRef.current = mainView;

  const handleTabChange = useCallback((tab: AgentTab) => {
    setMainView(tab);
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
    const current = mainViewRef.current;
    if (current === 'projects' || current === 'schedule') return;

    const expected: AgentTab =
      state.agentMode === 'cowork' ? 'cowork' : state.agentMode === 'chat' ? 'chat' : 'code';
    if (current !== expected) {
      setMainView(expected);
    }
  }, [state?.agentMode]);

  const navigateToPage = useCallback((view: 'projects' | 'schedule') => {
    setMainView(view);
    if (view === 'schedule') {
      setScheduleDialogOpen(false);
    }
  }, []);

  const handleSelectSession = useCallback((name: string) => {
    const mode = sessionModeForName(name);
    const tab: AgentTab = mode === 'build' ? 'code' : mode;
    setMainView(tab);
    void switchSession(name);
  }, [switchSession]);

  const handleNewSession = useCallback(() => {
    if (mainView === 'projects' || mainView === 'schedule') return;
    void newSession();
  }, [mainView, newSession]);

  const handleSend = useCallback((text: string) => {
    const tab: AgentTab = isAgentTab(mainView) ? mainView : 'cowork';
    void sendMessage(text, tab);
  }, [sendMessage, mainView]);

  const handleCreateScratch = useCallback((name: string, instructions: string) => {
    void createCoworkProject(name, { instructions, source: 'scratch' });
  }, [createCoworkProject]);

  const handleCreateScheduleWithAgent = useCallback(() => {
    const projectName = state?.coworkProjects.find((p) => p.id === state.coworkProjectId)?.name ?? 'this project';
    setScheduleDialogOpen(false);
    setMainView('cowork');
    void setMode('cowork');
    void sendMessage(
      `Help me create a scheduled task for Cowork project "${projectName}". Ask what frequency and instruction I want, then save it.`,
      'cowork'
    );
  }, [sendMessage, setMode, state?.coworkProjectId, state?.coworkProjects]);

  const handleSaveSchedule = useCallback((input: Parameters<typeof saveSchedule>[0]) => {
    void saveSchedule(input);
    setScheduleDialogOpen(false);
  }, [saveSchedule]);

  const handleRunSchedule = useCallback(async (id: string) => {
    setMainView('cowork');
    await setMode('cowork');
    await runSchedule(id);
  }, [runSchedule, setMode]);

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
  const isDedicatedPage = mainView === 'projects' || mainView === 'schedule';
  const activeTab: AgentTab = isAgentTab(mainView) ? mainView : 'cowork';

  const scheduleFormProps = {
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
          onSelect={handleSelectSession}
          onNew={handleNewSession}
          onNavigatePage={navigateToPage}
          mainView={mainView}
          coworkProjects={state.coworkProjects}
          coworkProjectId={state.coworkProjectId}
          agentMode={state.agentMode}
          deliverables={state.deliverables}
          schedulesCount={state.schedules?.length ?? 0}
          onSelectCoworkProject={selectCoworkProject}
          onCreateCoworkProject={() => navigateToPage('projects')}
          activeTab={activeTab}
          onTabChange={handleTabChange}
        />

        <div className="flex flex-1 min-w-0 min-h-0">
          <main className="chat-main flex min-h-0 min-w-0 flex-1 flex-col">
            {mainView === 'projects' && (
              <ProjectsPage
                projects={state.coworkProjects}
                activeProjectId={state.coworkProjectId}
                onSelect={selectCoworkProject}
                onCreateScratch={handleCreateScratch}
                onUseExistingFolder={() => void pickCoworkFolder()}
                onUpdate={updateCoworkProject}
                onDelete={deleteCoworkProject}
              />
            )}

            {mainView === 'schedule' && (
              <SchedulePage
                {...scheduleFormProps}
                onSave={handleSaveSchedule}
                onRun={handleRunSchedule}
              />
            )}

            {!isDedicatedPage && (
              <>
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

                {mainView !== 'chat' && <SubagentPanel subagents={state.subagents} />}
                <ChatView
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  coworkWorkspaceFolder={state.coworkWorkspaceFolder ?? undefined}
                  codeWorkspaceFolder={state.codeWorkspaceFolder ?? undefined}
                  messages={displayMessages}
                  streamText={streamText}
                  processing={processing}
                  status={status}
                  error={error}
                  onSend={handleSend}
                  onPickCoworkFolder={pickCoworkFolder}
                  onCreateCoworkProject={() => navigateToPage('projects')}
                />
                <InputBar
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  processing={processing}
                  commands={commands}
                  onSend={handleSend}
                  onInterrupt={interrupt}
                />
              </>
            )}
          </main>

          {mainView === 'cowork' && (
            <RightSidebar
              activeProject={activeProject}
              schedules={state.schedules ?? []}
              workspaceFiles={state.workspaceFiles ?? []}
              contextFiles={state.contextFiles ?? []}
              onOpenScheduleDialog={() => setScheduleDialogOpen(true)}
              onOpenSchedulePage={() => navigateToPage('schedule')}
            />
          )}
        </div>
      </SidebarLayout>

      <ScheduleDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        {...scheduleFormProps}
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