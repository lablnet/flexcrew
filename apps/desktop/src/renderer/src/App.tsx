import { useCallback } from 'react';
import { useSettings } from './hooks/useSettings.js';
import { SettingsDialog } from './components/settings/SettingsDialog.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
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
      navigation.setMainView(view);
      if (view === 'schedule') schedule.navigateToSchedule();
      else schedule.navigateToProjects();
    },
    [navigation, schedule],
  );

  const exportDesign = useCallback(async (format: DesignExportFormat) => {
    await window.agentApi.exportDesign(format);
  }, []);

  const createCoworkProject = useCallback(
    (name: string, instructions: string) => {
      void agent.createCoworkProject(name, { instructions, source: 'scratch' });
    },
    [agent],
  );

  if (!agent.ready) return <><AppLoadingScreen />{settingsDialog}</>;
  if (!agent.state) return <><AppErrorScreen message={agent.error ?? 'Agent did not initialize.'} /><button onClick={settings.show} className="fixed bottom-6 right-6 rounded-lg bg-indigo-600 px-4 py-2 text-white">Open settings</button>{settingsDialog}</>;

  return (
    <>
      <AppShell
        sidebar={
          navigation.sessionSidebarOpen ? (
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
              onOpenDatahub={navigation.openDatahub}
              onOpenFinance={navigation.openFinance}
              onCollapse={navigation.collapseSessionSidebar}
              onOpenSettings={settings.show}
            />
          ) : (
            <SessionSidebarRail onExpand={navigation.expandSessionSidebar} onOpenSettings={settings.show} />
          )
        }
      >
        <MainContent
          mainView={navigation.mainView}
          activeTab={navigation.activeTab}
          isDesignPage={navigation.isDesignPage}
          isDatahubPage={navigation.isDatahubPage}
          browserCovered={!!agent.pendingApproval || !!agent.pendingQA || schedule.dialogOpen || settings.open}
          dedicatedPage={navigation.dedicatedPage}
          state={agent.state}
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
    </>
  );
}
