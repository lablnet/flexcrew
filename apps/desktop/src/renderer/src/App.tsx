import { useCallback, useSyncExternalStore } from 'react';
import { useSettings } from './hooks/useSettings.js';
import { SettingsDialog } from './components/settings/SettingsDialog.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { DiagramExportFormat } from '@flexcrew/core/types/diagram.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';
import { useAppNavigation } from './hooks/useAppNavigation.js';
import { useScheduleController } from './hooks/useScheduleController.js';
import { useDataHubSchedules } from './hooks/useDataHubSchedules.js';
import { AppShell } from './layouts/AppShell.js';
import { MainContent } from './pages/MainContent.js';
import { SessionSidebar } from './components/shell/SessionSidebar.js';
import { SessionSidebarRail } from './components/shell/SessionSidebarRail.js';
import { AppLoadingScreen } from './components/shell/AppLoadingScreen.js';
import { AppErrorScreen } from './components/shell/AppErrorScreen.js';
import { ApprovalModal } from './components/modals/ApprovalModal.js';
import { QAModal } from './components/modals/QAModal.js';
import { ScheduleDialog } from './components/schedule/ScheduleDialog.js';
import { useSideChat } from './hooks/useSideChat.js';
import { SideChatLauncherContext } from './components/sideChat/SideChatLauncher.js';
import { SideChatPanel } from './components/sideChat/SideChatPanel.js';
import { FileViewerProvider } from './contexts/FileViewerContext.js';

const sideChatModes = {
  cowork: { agent: 'cowork', label: 'Cowork' },
  code: { agent: 'build', label: 'Code' },
  finance: { agent: 'finance', label: 'Finance' },
  datahub: { agent: 'datahub', label: 'DataHub' },
  design: { agent: 'design', label: 'Design' },
  diagram: { agent: 'diagram', label: 'Diagram' },
} as const;

const compactWindow = '(max-width: 1399px)';
function subscribeToWindowSize(onChange: () => void) {
  const media = window.matchMedia(compactWindow);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}
const isCompactWindow = () => window.matchMedia(compactWindow).matches;

export function App() {
  const agent = useDesktopAgent();
  const dataHub = useDataHubSchedules();
  const settings = useSettings();
  const settingsDialog = settings.open ? <SettingsDialog open onboarding={settings.onboarding} snapshot={settings.snapshot}
    error={settings.error} processing={agent.processing} onClose={() => settings.setOpen(false)}
    onSaved={next => { settings.setSnapshot(next); if (!agent.state) void agent.retryInit(); }} onReload={() => void settings.refresh()} /> : null;

  const navigation = useAppNavigation({
    agentMode: agent.state?.agentMode,
    switchSession: agent.switchSession,
    newSession: agent.newSession,
    sendMessage: agent.sendMessage,
    setMode: agent.setMode,
    clearViewingScheduleRun: agent.clearViewingScheduleRun,
  });
  const mode = navigation.mainView in sideChatModes
    ? sideChatModes[navigation.mainView as keyof typeof sideChatModes]
    : undefined;
  const state = agent.state;
  const anchor = mode && state?.agentMode === mode.agent && !state.viewingScheduleRun
    ? { scope: JSON.stringify([mode.agent, state.sessionName, state.projectRoot, state.sideChatGeneration]),
        sessionName: state.sessionName, projectRoot: state.projectRoot }
    : null;
  const sideChat = useSideChat(anchor);
  const compact = useSyncExternalStore(subscribeToWindowSize, isCompactWindow);
  const compactDock = sideChat.open && compact;

  const schedule = useScheduleController({
    schedules: agent.state?.schedules,
    coworkProjects: agent.state?.coworkProjects ?? [],
    coworkProjectId: agent.state?.coworkProjectId,
    projectRoot: agent.state?.projectRoot ?? '',
    coworkWorkspaceFolder: agent.state?.coworkWorkspaceFolder ?? null,
    permissionMode: agent.state?.permissionMode ?? 'ask',
    getScheduleRuns: agent.getScheduleRuns,
    saveSchedule: agent.saveSchedule,
    deleteSchedule: agent.deleteSchedule,
    runSchedule: agent.runSchedule,
    viewScheduleRun: agent.viewScheduleRun,
    sendMessage: agent.sendMessage,
    setMode: agent.setMode,
    pickCoworkFolder: agent.pickCoworkFolder,
    setPermissionMode: agent.setPermissionMode,
    setMainView: navigation.setMainView,
  });

  const navigateToPage = useCallback(
    (view: 'projects' | 'schedule') => {
      if (sideChat.anyBusy) return;
      navigation.setMainView(view);
      if (view === 'schedule') schedule.navigateToSchedule();
      else schedule.navigateToProjects();
    },
    [navigation, schedule, sideChat.anyBusy],
  );

  const exportDesign = useCallback(async (format: DesignExportFormat) => {
    await window.agentApi.exportDesign(format);
  }, []);

  const exportDiagram = useCallback(
    async (
      format: DiagramExportFormat,
      options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number },
    ): Promise<string | null> => {
      return window.agentApi.exportDiagram(format, options);
    },
    [],
  );

  const createCoworkProject = useCallback(
    (name: string, instructions: string) => {
      void agent.createCoworkProject(name, { instructions, source: 'scratch' });
    },
    [agent],
  );

  if (!agent.ready) return <><AppLoadingScreen />{settingsDialog}</>;
  if (!agent.state) return <><AppErrorScreen message={agent.error ?? 'Agent did not initialize.'} /><button onClick={settings.show} className="fixed bottom-6 right-6 rounded-lg bg-indigo-600 px-4 py-2 text-white">Open settings</button>{settingsDialog}</>;

  return (
    <SideChatLauncherContext.Provider value={anchor ? sideChat : null}>
      <FileViewerProvider>
      <AppShell
        sidebarDisabled={sideChat.anyBusy}
        sidebar={
          navigation.sessionSidebarOpen && !compactDock ? (
            <SessionSidebar
              sessions={agent.sessions}
              activeSession={agent.state.sessionName}
              projectRoot={agent.state.projectRoot}
              onSelect={navigation.selectSession}
              onNew={navigation.createSession}
              onNavigatePage={navigateToPage}
              mainView={navigation.mainView}
              coworkProjects={agent.state.coworkProjects}
              coworkProjectId={agent.state.coworkProjectId}
              agentMode={agent.state.agentMode}
              deliverables={agent.state.deliverables}
              schedulesCount={(agent.state.schedules?.length ?? 0) + dataHub.schedules.length}
              onSelectCoworkProject={agent.selectCoworkProject}
              onCreateCoworkProject={() => navigateToPage('projects')}
              activeTab={navigation.mainView === 'finance' ? 'finance' : navigation.activeTab}
              onTabChange={navigation.changeTab}
              onOpenDesign={navigation.openDesign}
              onOpenDiagram={navigation.openDiagram}
              onOpenDatahub={navigation.openDatahub}
              onOpenFinance={navigation.openFinance}
              onCollapse={navigation.collapseSessionSidebar}
              onOpenSettings={settings.show}
            />
          ) : (
            <SessionSidebarRail onExpand={compactDock ? sideChat.close : navigation.expandSessionSidebar} onOpenSettings={settings.show} />
          )
        }
      >
        <MainContent
          mainView={navigation.mainView}
          activeTab={navigation.activeTab}
          isDesignPage={navigation.isDesignPage}
          isDiagramPage={navigation.isDiagramPage}
          isDatahubPage={navigation.isDatahubPage}
          browserCovered={!!agent.pendingApproval || !!agent.pendingQA || schedule.dialogOpen || settings.open}
          compactDock={compactDock}
          dedicatedPage={navigation.dedicatedPage}
          state={agent.state}
          permissionMode={agent.state.permissionMode}
          onSetPermissionMode={agent.setPermissionMode}
          displayMessages={agent.displayMessages}
          streamText={agent.streamText}
          processing={agent.processing}
          status={agent.status}
          error={agent.error}
          commands={agent.commands}
          scheduleFormProps={schedule.formProps}
          selectedSchedule={schedule.selected}
          scheduleRuns={schedule.runs}
          runsLoading={schedule.runsLoading}
          runningScheduleIds={schedule.runningIds}
          onSend={navigation.send}
          onInterrupt={agent.interrupt}
          onExportDesign={(format) => void exportDesign(format)}
          onPatchCanvas={(patch) => void agent.patchDesignCanvas(patch)}
          onExportDiagram={(format, options) => exportDiagram(format, options)}
          onPatchDiagram={(patch) => void agent.patchDiagramDocument(patch)}
          onRestoreDiagramRevision={(pageId, revisionId) => void agent.restoreDiagramRevision(pageId, revisionId)}
          onPickWorkspace={(tab) => void agent.pickWorkspaceForTab(tab)}
          pickingWorkspace={agent.pickingWorkspace}
          onNavigateProjects={() => navigateToPage('projects')}
          onSelectSchedule={schedule.setSelectedId}
          onBackFromScheduleDetail={() => schedule.setSelectedId(null)}
          onSaveSchedule={schedule.save}
          onRunSchedule={schedule.run}
          onRefreshRuns={() => {
            if (schedule.selectedId) void schedule.refreshRuns(schedule.selectedId);
          }}
          onViewScheduleRun={schedule.viewRun}
          setMode={agent.setMode}
          connectFolders={agent.connectFolders}
          clearViewingScheduleRun={agent.clearViewingScheduleRun}
          pickCoworkFolder={agent.pickCoworkFolder}
          removeCoworkFolder={agent.removeCoworkFolder}
          setCoworkPrimaryFolder={agent.setCoworkPrimaryFolder}
          selectCoworkProject={agent.selectCoworkProject}
          createCoworkProject={createCoworkProject}
          updateCoworkProject={agent.updateCoworkProject}
          deleteCoworkProject={agent.deleteCoworkProject}
          openScheduleDialog={schedule.openDialog}
          openSchedulePage={() => navigateToPage('schedule')}
        />
        {mode && sideChat.open && (
          <SideChatPanel chat={sideChat} mode={mode.label} model={agent.state.model}
            mainBusy={agent.processing || (!!agent.state.processing && !sideChat.busy)} />
        )}
      </AppShell>
      {settingsDialog}

      <ScheduleDialog
        open={schedule.dialogOpen}
        onOpenChange={schedule.setDialogOpen}
        {...schedule.formProps}
        onSave={schedule.save}
      />

      {agent.pendingApproval && (
        <ApprovalModal approval={agent.pendingApproval} onApprove={agent.approve} />
      )}

      {agent.pendingQA && (
        <QAModal qa={agent.pendingQA} onSubmit={agent.submitQA} onCancel={agent.cancelQA} />
      )}
      </FileViewerProvider>
    </SideChatLauncherContext.Provider>
  );
}
