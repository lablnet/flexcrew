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
import { BuildSidebar } from './components/BuildSidebar.js';
import { ProjectsPage } from './components/ProjectsPage.js';
import { SchedulePage } from './components/SchedulePage.js';
import { ScheduleDetailPage } from './components/ScheduleDetailPage.js';
import { ScheduleDialog } from './components/ScheduleDialog.js';
import { DesignPage } from './components/DesignPage.js';
import type { DesignExportFormat } from '@agentbuild/core/types/design.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';
import { sessionModeForName } from '@agentbuild/core/utils/sessionNames.js';
import type { MainView } from '../../shared/types/workspace.js';
import type { ScheduleRun } from '../../shared/types/agent.js';
import { Clock, X, PanelLeftOpen } from 'lucide-react';
import { formatHistoryTime } from './components/ScheduleDetailPage.js';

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
    pickWorkspaceForTab,
    pickingWorkspace,
    pickCoworkFolder,
    removeCoworkFolder,
    setCoworkPrimaryFolder,
    selectCoworkProject,
    createCoworkProject,
    updateCoworkProject,
    deleteCoworkProject,
    setPermissionMode,
    saveSchedule,
    deleteSchedule,
    runSchedule,
    getScheduleRuns,
    viewScheduleRun,
    clearViewingScheduleRun,
    patchDesignCanvas,
  } = useDesktopAgent();

  const [mainView, setMainView] = useState<MainView>('cowork');
  const [sessionSidebarOpen, setSessionSidebarOpen] = useState(true);
  const [agentTab, setAgentTab] = useState<AgentTab>('cowork');
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [scheduleRuns, setScheduleRuns] = useState<ScheduleRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runningScheduleIds, setRunningScheduleIds] = useState<Set<string>>(() => new Set());
  const mainViewRef = useRef(mainView);
  mainViewRef.current = mainView;

  const handleTabChange = useCallback((tab: AgentTab) => {
    setAgentTab(tab);
    setMainView(tab);
    if (tab === 'cowork') {
      setMode('cowork');
    } else if (tab === 'chat') {
      setMode('chat');
    } else {
      setMode('build');
    }
  }, [setMode]);

  const handleOpenDesign = useCallback(() => {
    setMainView('design');
    void setMode('design');
  }, [setMode]);

  const handleExportDesign = useCallback(async (format: DesignExportFormat) => {
    await window.agentApi.exportDesign(format);
  }, []);

  useEffect(() => {
    if (!state?.agentMode) return;
    const current = mainViewRef.current;
    if (current === 'projects' || current === 'schedule') return;

    if (state.agentMode === 'design') {
      if (current !== 'design') {
        setMainView('design');
      }
      return;
    }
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
    } else {
      setSelectedScheduleId(null);
    }
  }, []);

  const refreshScheduleRuns = useCallback(async (scheduleId: string) => {
    setRunsLoading(true);
    try {
      const runs = await getScheduleRuns(scheduleId);
      setScheduleRuns(runs);
    } finally {
      setRunsLoading(false);
    }
  }, [getScheduleRuns]);

  useEffect(() => {
    if (!selectedScheduleId) {
      setScheduleRuns([]);
      return;
    }
    void refreshScheduleRuns(selectedScheduleId);
  }, [selectedScheduleId, refreshScheduleRuns]);

  useEffect(() => {
    const onStart = ({ taskId }: { taskId: string }) => {
      setRunningScheduleIds((prev) => new Set(prev).add(taskId));
      if (selectedScheduleId === taskId) void refreshScheduleRuns(taskId);
    };
    const onEnd = ({ taskId }: { taskId: string }) => {
      setRunningScheduleIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      if (selectedScheduleId === taskId) void refreshScheduleRuns(taskId);
    };
    const unsubStart = window.agentApi.onScheduleRun(onStart);
    const unsubEnd = window.agentApi.onScheduleRunEnd(onEnd);
    return () => {
      unsubStart();
      unsubEnd();
    };
  }, [selectedScheduleId, refreshScheduleRuns]);

  const handleSelectSession = useCallback((name: string) => {
    const mode = sessionModeForName(name);
    if (mode === 'design') {
      setMainView('design');
    } else {
      const tab: AgentTab = mode === 'build' ? 'code' : mode as AgentTab;
      setAgentTab(tab);
      setMainView(tab);
    }
    void switchSession(name);
  }, [switchSession]);

  const handleNewSession = useCallback(() => {
    if (mainView === 'design') {
      void clearViewingScheduleRun();
      void newSession('design');
      return;
    }

    const tab: AgentTab = isAgentTab(mainView) ? mainView : agentTab;
    const mode = tab === 'code' ? 'build' : tab;

    if (mainView === 'projects' || mainView === 'schedule') {
      setSelectedScheduleId(null);
      setMainView(tab);
      setAgentTab(tab);
    }

    void clearViewingScheduleRun();
    void newSession(mode);
  }, [mainView, agentTab, newSession, clearViewingScheduleRun]);

  const handleSend = useCallback((text: string, attachments?: import('../../shared/types.js').MessageAttachment[]) => {
    if (mainView === 'design') {
      void sendMessage(text, 'design', attachments);
      return;
    }
    const tab: AgentTab = isAgentTab(mainView) ? mainView : 'cowork';
    void sendMessage(text, tab, attachments);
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
    try {
      await runSchedule(id);
      await refreshScheduleRuns(id);
    } catch {
      // Error is surfaced via agent:error and schedule detail header.
    }
  }, [runSchedule, refreshScheduleRuns]);

  const handleViewScheduleRun = useCallback(async (runId: string) => {
    const s = await viewScheduleRun(runId);
    const tab: AgentTab =
      s.agentMode === 'build' ? 'code' : s.agentMode === 'chat' ? 'chat' : 'cowork';
    setMainView(tab);
  }, [viewScheduleRun]);

  const handleDeleteSchedule = useCallback(async (id: string) => {
    await deleteSchedule(id);
    if (selectedScheduleId === id) {
      setSelectedScheduleId(null);
    }
  }, [deleteSchedule, selectedScheduleId]);

  const handleRefreshSelectedRuns = useCallback(() => {
    if (selectedScheduleId) void refreshScheduleRuns(selectedScheduleId);
  }, [selectedScheduleId, refreshScheduleRuns]);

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
  const isDesignPage = mainView === 'design';
  const activeTab: 'chat' | 'cowork' | 'code' | 'design' = isDesignPage
    ? 'design'
    : isAgentTab(mainView)
      ? mainView
      : agentTab;
  const selectedSchedule = selectedScheduleId
    ? state.schedules?.find((s) => s.id === selectedScheduleId)
    : undefined;

  const scheduleFormProps = {
    schedules: state.schedules ?? [],
    projects: state.coworkProjects,
    activeProjectId: state.coworkProjectId,
    projectRoot: state.projectRoot,
    coworkWorkspaceFolder: state.coworkWorkspaceFolder,
    permissionMode: state.permissionMode,
    onDelete: handleDeleteSchedule,
    onPickFolder: pickCoworkFolder,
    onSetPermissionMode: setPermissionMode,
    onCreateWithAgent: handleCreateScheduleWithAgent,
  };

  return (
    <>
      <SidebarLayout className="h-full min-h-0 overflow-hidden">
        {sessionSidebarOpen ? (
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
            onOpenDesign={handleOpenDesign}
            onCollapse={() => setSessionSidebarOpen(false)}
          />
        ) : (
          <div className="shrink-0 flex flex-col items-center justify-end py-3 px-1 border-r border-white/[0.06] bg-[#141416] w-10">
            <button
              type="button"
              onClick={() => setSessionSidebarOpen(true)}
              title="Show sidebar"
              className="p-1.5 rounded-lg hover:bg-white/[0.06] text-muted-foreground hover:text-white border-0 cursor-pointer bg-transparent"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="flex flex-1 min-w-0 min-h-0 relative">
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

            {mainView === 'schedule' && selectedSchedule && (
              <ScheduleDetailPage
                schedule={selectedSchedule}
                runs={scheduleRuns}
                runsLoading={runsLoading}
                running={
                  runningScheduleIds.has(selectedSchedule.id)
                  || selectedSchedule.lastRunStatus === 'running'
                }
                error={error}
                projects={state.coworkProjects}
                activeProjectId={state.coworkProjectId}
                projectRoot={state.projectRoot}
                coworkWorkspaceFolder={state.coworkWorkspaceFolder}
                permissionMode={state.permissionMode}
                onBack={() => setSelectedScheduleId(null)}
                onRun={() => handleRunSchedule(selectedSchedule.id)}
                onSave={handleSaveSchedule}
                onDelete={handleDeleteSchedule}
                onViewRun={handleViewScheduleRun}
                onRefreshRuns={handleRefreshSelectedRuns}
                onPickFolder={pickCoworkFolder}
                onSetPermissionMode={setPermissionMode}
                onCreateWithAgent={handleCreateScheduleWithAgent}
              />
            )}

            {mainView === 'schedule' && !selectedSchedule && (
              <SchedulePage
                {...scheduleFormProps}
                onSave={handleSaveSchedule}
                onRun={handleRunSchedule}
                onSelectSchedule={setSelectedScheduleId}
                runningScheduleIds={runningScheduleIds}
              />
            )}

            {isDesignPage && (
              <DesignPage
                sessionName={state.sessionName}
                model={state.model}
                agentMode={state.agentMode}
                contextUsage={state.contextUsage}
                designWorkspaceFolder={state.designWorkspaceFolder}
                messages={displayMessages}
                streamText={streamText}
                processing={processing}
                status={status}
                error={error}
                commands={commands}
                designDocument={state.designDocument}
                onSend={handleSend}
                onInterrupt={interrupt}
                onExport={(format) => void handleExportDesign(format)}
                onPatchCanvas={(patch) => void patchDesignCanvas(patch)}
                onPickWorkspace={(tab) => void pickWorkspaceForTab(tab)}
                pickingWorkspace={pickingWorkspace}
              />
            )}

            {!isDedicatedPage && !isDesignPage && (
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

                {state.viewingScheduleRun && (
                  <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[#6366f1]/20 bg-[#6366f1]/10 px-4 py-2">
                    <div className="flex items-center gap-2 min-w-0 text-xs text-[#c7d2fe]">
                      <Clock className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {processing ? 'Live run' : 'Viewing run'} of{' '}
                        <strong className="font-medium text-white">{state.viewingScheduleRun.scheduleName}</strong>
                        {' '}from {formatHistoryTime(state.viewingScheduleRun.startedAt)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void clearViewingScheduleRun()}
                      className="shrink-0 p-1 rounded-md hover:bg-white/[0.08] text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer"
                      title="Dismiss"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {mainView !== 'chat' && <SubagentPanel subagents={state.subagents} />}
                <ChatView
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  sessionName={state.sessionName}
                  coworkWorkspaceFolder={state.coworkWorkspaceFolder ?? undefined}
                  coworkConnectedDirs={state.connectedDirs}
                  codeWorkspaceFolder={state.codeWorkspaceFolder ?? undefined}
                  messages={displayMessages}
                  streamText={streamText}
                  processing={processing}
                  status={status}
                  error={error}
                  onSend={handleSend}
                  onPickCoworkFolder={pickCoworkFolder}
                  onRemoveCoworkFolder={removeCoworkFolder}
                  onSetCoworkPrimaryFolder={setCoworkPrimaryFolder}
                  onCreateCoworkProject={() => navigateToPage('projects')}
                />
                <InputBar
                  agentMode={state.agentMode}
                  activeTab={activeTab}
                  sessionName={state.sessionName}
                  codeWorkspaceFolder={state.codeWorkspaceFolder ?? undefined}
                  coworkWorkspaceFolder={state.coworkWorkspaceFolder ?? undefined}
                  coworkConnectedDirs={state.connectedDirs}
                  processing={processing}
                  commands={commands}
                  onSend={handleSend}
                  onInterrupt={interrupt}
                  onPickWorkspace={(tab) => void pickWorkspaceForTab(tab)}
                  pickingWorkspace={pickingWorkspace}
                />
              </>
            )}
          </main>

          {mainView === 'cowork' && (
            <RightSidebar
              activeProject={activeProject}
              schedules={state.schedules ?? []}
              todos={state.todos ?? []}
              contextFiles={state.contextFiles ?? []}
              coworkWorkspaceFolder={state.coworkWorkspaceFolder}
              connectedDirs={state.connectedDirs}
              onOpenScheduleDialog={() => setScheduleDialogOpen(true)}
              onOpenSchedulePage={() => navigateToPage('schedule')}
              onAddFolders={pickCoworkFolder}
              onRemoveFolder={removeCoworkFolder}
              onSetPrimaryFolder={setCoworkPrimaryFolder}
            />
          )}

          {mainView === 'code' && (
            <BuildSidebar
              codeWorkspaceFolder={state.codeWorkspaceFolder}
              contextFiles={state.contextFiles ?? []}
              todos={state.todos ?? []}
              onPickWorkspace={() => void pickWorkspaceForTab('code')}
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