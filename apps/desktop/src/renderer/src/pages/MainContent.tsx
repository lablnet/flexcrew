import { useAppCommands } from '../hooks/useAppCommands.js';
import { CHAT_MIN_WIDTH, RIGHT_SIDEBAR_MIN_WIDTH } from '../lib/layout/sidePanels.js';
import { useSidebarBrowser } from '../hooks/useSidebarBrowser.js';
import type { DesignCanvasPatch, DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { DiagramCanvasPatch, DiagramExportFormat } from '@flexcrew/core/types/diagram.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduleRun, ScheduledTask } from '@flexcrew/core/types/schedule.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ChatMessage, MessageAttachment, SkillInfo, SlashCommandInfo } from '../../../shared/types.js';
import type { DesktopAgentState } from '../../../shared/types/agent.js';
import type { MainView, ScheduleInput } from '../../../shared/types/workspace.js';
import type { ActiveTab } from '../lib/navigation.js';
import type { WorkspaceTab } from '../lib/workspacePicker.js';
import { DesignPage } from './DesignPage.js';
import { DiagramPage } from './DiagramPage.js';
import { DataHubPage } from './DataHubPage.js';
import { FinancePage } from './FinancePage.js';
import { ProjectsPage } from './ProjectsPage.js';
import { SchedulePage } from './SchedulePage.js';
import { ScheduleDetailPage } from './ScheduleDetailPage.js';
import { AgentChatPage } from './AgentChatPage.js';
import { RightSidebar } from '../components/cowork/RightSidebar.js';
import { BuildSidebar } from '../components/code/BuildSidebar.js';

export interface ScheduleFormProps {
  schedules: ScheduledTask[];
  projects: CoworkProject[];
  activeProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  onDelete: (id: string) => void | Promise<void>;
  onPickFolder: () => void | Promise<unknown>;
  onSetPermissionMode: (mode: PermissionMode) => void;
  onCreateWithAgent: () => void;
}

import type { SidebarDockProps } from '../lib/sidebarDock.js';

/** Which page is in front. */
export interface MainContentView {
  mainView: MainView;
  activeTab: ActiveTab;
  isDesignPage: boolean;
  isDiagramPage: boolean;
  isDatahubPage: boolean;
  dedicatedPage: boolean;
}

/** What the window has room for, and what covers the page. */
export interface MainContentLayout {
  browserCovered?: boolean;
  /** Whether the right sidebar fits beside the chat (`rightSidebarFits`). */
  showRightSidebar?: boolean;
  /** The browser opened or closed in the right sidebar, so the layout can make room for it. */
  onSidebarBrowserChange?: (open: boolean) => void;
}

/** The open chat: its transcript, the turn in progress and sending. */
export interface MainContentChat {
  displayMessages: ChatMessage[];
  streamText: string;
  processing: boolean;
  status: string;
  error: string | null;
  commands: SlashCommandInfo[];
  skills?: SkillInfo[];
  onSend: (text: string, attachments?: MessageAttachment[]) => void;
  onInterrupt: () => void;
  permissionMode?: PermissionMode;
  onSetPermissionMode?: (mode: PermissionMode) => void;
}

/** The chat's folder and mode. */
export interface MainContentWorkspace {
  onPickWorkspace: (tab: WorkspaceTab) => void;
  pickingWorkspace: boolean;
  setMode: (mode: AgentMode) => void;
  connectFolders: () => void;
  /** Start a Server chat on a saved machine (the picker of a Server chat without one). */
  startServerChat: (machineId: string) => Promise<void>;
}

/** Cowork folders and projects. */
export interface MainContentCowork {
  pickCoworkFolder: () => void | Promise<unknown>;
  removeCoworkFolder: (path: string) => void;
  setCoworkPrimaryFolder: (path: string) => void;
  selectCoworkProject: (id: string) => void;
  createCoworkProject: (name: string, instructions: string) => void;
  updateCoworkProject: (project: CoworkProject) => void;
  deleteCoworkProject: (id: string) => void;
  onNavigateProjects: () => void;
}

/** Scheduled tasks and their runs. */
export interface MainContentSchedules {
  scheduleFormProps: ScheduleFormProps;
  selectedSchedule?: ScheduledTask;
  scheduleRuns: ScheduleRun[];
  runsLoading: boolean;
  runningScheduleIds: Set<string>;
  onSelectSchedule: (id: string) => void;
  onBackFromScheduleDetail: () => void;
  onSaveSchedule: (input: ScheduleInput) => void | Promise<unknown>;
  onRunSchedule: (id: string) => Promise<void>;
  onRefreshRuns: () => void;
  onViewScheduleRun: (runId: string) => Promise<void>;
  clearViewingScheduleRun: () => void;
  openScheduleDialog: () => void;
  openSchedulePage: () => void;
}

/** The Design canvas. */
export interface MainContentDesign {
  onExportDesign: (format: DesignExportFormat) => void;
  onPatchCanvas: (patch: DesignCanvasPatch) => void;
}

/** The Diagram document. */
export interface MainContentDiagram {
  onExportDiagram: (
    format: DiagramExportFormat,
    options?: { pageId?: string; svgMarkup?: string; pngDataUrl?: string; background?: string; scale?: number },
  ) => Promise<string | null>;
  onPatchDiagram: (patch: DiagramCanvasPatch) => void;
  onRestoreDiagramRevision: (pageId: string | undefined, revisionId: string) => void;
}

/** The dock beside the chat, as the side panels see it. */
export interface MainContentDock extends SidebarDockProps {
  /** The browser pane was asked for while it is docked: bring the docked pane to the front. */
  onShowDockedBrowser?: () => void;
}

/**
 * What the main area needs, grouped by what it is about, so a page's props travel together and a
 * new one has an obvious home.
 */
export interface MainContentProps {
  state: DesktopAgentState;
  view: MainContentView;
  layout: MainContentLayout;
  dock: MainContentDock;
  chat: MainContentChat;
  workspace: MainContentWorkspace;
  cowork: MainContentCowork;
  schedules: MainContentSchedules;
  design: MainContentDesign;
  diagram: MainContentDiagram;
}

export function MainContent({ state, view, layout, dock, chat, workspace, cowork, schedules, design, diagram }: MainContentProps) {
  const { mainView, activeTab, isDesignPage, isDiagramPage, isDatahubPage, dedicatedPage } = view;
  const { displayMessages, streamText, processing, status, error, commands, skills, onSend, onInterrupt } = chat;
  const { onPickWorkspace, pickingWorkspace, setMode, connectFolders, startServerChat } = workspace;
  const { pickCoworkFolder, removeCoworkFolder, setCoworkPrimaryFolder, selectCoworkProject, createCoworkProject, updateCoworkProject, deleteCoworkProject, onNavigateProjects } = cowork;
  const { scheduleFormProps, selectedSchedule, scheduleRuns, runsLoading, runningScheduleIds, onSelectSchedule, onBackFromScheduleDetail, onSaveSchedule, onRunSchedule, onRefreshRuns, onViewScheduleRun, clearViewingScheduleRun, openScheduleDialog, openSchedulePage } = schedules;
  const { onExportDesign, onPatchCanvas } = design;
  const { onExportDiagram, onPatchDiagram, onRestoreDiagramRevision } = diagram;

  const activeProject = state.coworkProjects.find((p) => p.id === state.coworkProjectId);
  // A browser in the dock is the one browser of this chat: asking for it brings that pane forward.
  const hasSidePanel = mainView === 'cowork' || mainView === 'code';
  const sidebarBrowser = useSidebarBrowser({ sessionName: state.sessionName, docked: !!dock.browserDocked, onShowDocked: dock.onShowDockedBrowser, active: hasSidePanel, onShownChange: layout.onSidebarBrowserChange });
  const { show: showBrowser } = sidebarBrowser;
  useAppCommands((command) => {
    if (command.type === 'open-browser') showBrowser();
  });
  // Handing the browser to the dock: it leaves the side panel so only one of them shows the page.
  const dockBrowser = dock.onDockBrowser ? () => { sidebarBrowser.close(); dock.onDockBrowser?.(); } : undefined;
  const sidebarBrowserOpen = sidebarBrowser.shown;
  // The layout already made what room it could for a sidebar that holds the browser (`sidePanelLayout`).
  const rightSidebarShown = hasSidePanel && layout.showRightSidebar !== false;

  return (
    <div className="flex flex-1 min-h-0" style={{ minWidth: CHAT_MIN_WIDTH + (rightSidebarShown ? RIGHT_SIDEBAR_MIN_WIDTH : 0) }}>
      <div hidden={mainView !== 'finance'} className={mainView === 'finance' ? 'flex-1 min-w-0 min-h-0' : 'hidden'}>
        <FinancePage
          active={mainView === 'finance'}
          agentReady={mainView === 'finance' && state.agentMode === 'finance'}
          sessionName={state.sessionName}
          model={state.model}
          messages={displayMessages}
          streamText={streamText}
          processing={processing}
          status={status}
          error={error}
          skills={skills ?? state?.skills ?? []}
          onInterrupt={onInterrupt}
        />
      </div>
      {mainView === 'projects' && (
        <main className="chat-main flex min-h-0 flex-1 flex-col" style={{ minWidth: CHAT_MIN_WIDTH }}>
          <ProjectsPage
            projects={state.coworkProjects}
            activeProjectId={state.coworkProjectId}
            onSelect={selectCoworkProject}
            onCreateScratch={createCoworkProject}
            onUseExistingFolder={() => void pickCoworkFolder()}
            onUpdate={updateCoworkProject}
            onDelete={deleteCoworkProject}
          />
        </main>
      )}

      {mainView === 'schedule' && selectedSchedule && (
        <main className="chat-main flex min-h-0 flex-1 flex-col" style={{ minWidth: CHAT_MIN_WIDTH }}>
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
            onBack={onBackFromScheduleDetail}
            onRun={() => onRunSchedule(selectedSchedule.id)}
            onSave={onSaveSchedule}
            onDelete={scheduleFormProps.onDelete}
            onViewRun={onViewScheduleRun}
            onRefreshRuns={onRefreshRuns}
            onPickFolder={pickCoworkFolder}
            onSetPermissionMode={scheduleFormProps.onSetPermissionMode}
            onCreateWithAgent={scheduleFormProps.onCreateWithAgent}
          />
        </main>
      )}

      {mainView === 'schedule' && !selectedSchedule && (
        <main className="chat-main flex min-h-0 flex-1 flex-col" style={{ minWidth: CHAT_MIN_WIDTH }}>
          <SchedulePage
            {...scheduleFormProps}
            onSave={onSaveSchedule}
            onRun={onRunSchedule}
            onSelectSchedule={onSelectSchedule}
            runningScheduleIds={runningScheduleIds}
          />
        </main>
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
          skills={skills ?? state?.skills ?? []}
          designDocument={state.designDocument}
          onSend={onSend}
          onInterrupt={onInterrupt}
          onExport={onExportDesign}
          onPatchCanvas={onPatchCanvas}
          onPickWorkspace={onPickWorkspace}
          pickingWorkspace={pickingWorkspace}
        />
      )}

      {mainView === 'diagram' && state.agentMode !== 'diagram' && (
        <div role="status" className="flex flex-1 items-center justify-center text-sm text-subtle">Opening Diagram…</div>
      )}

      {isDiagramPage && state.agentMode === 'diagram' && (
        <DiagramPage
          sessionName={state.sessionName}
          model={state.model}
          agentMode={state.agentMode}
          contextUsage={state.contextUsage}
          diagramWorkspaceFolder={state.diagramWorkspaceFolder}
          messages={displayMessages}
          streamText={streamText}
          processing={processing}
          status={status}
          error={error}
          commands={commands}
          diagramDocument={state.diagramDocument}
          onSend={onSend}
          onInterrupt={onInterrupt}
          onExport={onExportDiagram}
          onPatchDiagram={onPatchDiagram}
          onRestoreRevision={onRestoreDiagramRevision}
          onPickWorkspace={onPickWorkspace}
          pickingWorkspace={pickingWorkspace}
        />
      )}

      {mainView === 'datahub' && state.agentMode !== 'datahub' && (
        <div role="status" className="flex flex-1 items-center justify-center text-sm text-subtle">Opening DataHub…</div>
      )}

      {isDatahubPage && state.agentMode === 'datahub' && (
        <DataHubPage
          browserCovered={layout.browserCovered}
          sessionName={state.sessionName}
          model={state.model}
          agentMode={state.agentMode}
          contextUsage={state.contextUsage}
          messages={displayMessages}
          streamText={streamText}
          processing={processing}
          status={status}
          error={error}
          commands={commands}
          skills={skills ?? state?.skills ?? []}
          onSend={onSend}
          onInterrupt={onInterrupt}
        />
      )}

      {!dedicatedPage && !isDesignPage && !isDiagramPage && mainView !== 'datahub' && (
        <AgentChatPage
          mainView={mainView}
          activeTab={activeTab}
          sessionName={state.sessionName}
          model={state.model}
          contextUsage={state.contextUsage}
          agentMode={state.agentMode}
          projectRoot={state.projectRoot}
          connectedDirs={state.connectedDirs}
          coworkProjectName={activeProject?.name}
          vmStatus={state.vmStatus}
          coworkWorkspaceFolder={state.coworkWorkspaceFolder}
          codeWorkspaceFolder={state.codeWorkspaceFolder}
          messages={displayMessages}
          streamText={streamText}
          processing={processing}
          status={status}
          error={error}
          commands={commands}
          skills={skills ?? state?.skills ?? []}
          subagents={state.subagents}
          deliverables={state.deliverables}
          remote={state.remote}
          startServerChat={startServerChat}
          permissionMode={chat.permissionMode ?? state.permissionMode}
          worktree={state.worktree}
          onSetPermissionMode={chat.onSetPermissionMode}
          viewingScheduleRun={state.viewingScheduleRun}
          onModeChange={setMode}
          onConnectFolders={connectFolders}
          onClearViewingScheduleRun={() => void clearViewingScheduleRun()}
          onSend={onSend}
          onInterrupt={onInterrupt}
          onPickCoworkFolder={pickCoworkFolder}
          onRemoveCoworkFolder={removeCoworkFolder}
          onSetCoworkPrimaryFolder={setCoworkPrimaryFolder}
          onOpenProjects={onNavigateProjects}
          onPickWorkspace={onPickWorkspace}
          pickingWorkspace={pickingWorkspace}
        />
      )}

      {mainView === 'cowork' && rightSidebarShown && (
        <RightSidebar
          activeProject={activeProject}
          schedules={state.schedules ?? []}
          todos={state.todos ?? []}
          contextFiles={state.contextFiles ?? []}
          coworkWorkspaceFolder={state.coworkWorkspaceFolder}
          connectedDirs={state.connectedDirs}
          onOpenScheduleDialog={openScheduleDialog}
          onOpenSchedulePage={openSchedulePage}
          onAddFolders={pickCoworkFolder}
          onRemoveFolder={removeCoworkFolder}
          onSetPrimaryFolder={setCoworkPrimaryFolder}
          sessionName={state.sessionName}
          browserOpen={sidebarBrowserOpen}
          onToggleBrowser={sidebarBrowser.toggle}
          browserCovered={layout.browserCovered}
          browserDocked={dock.browserDocked}
          onDockBrowser={dockBrowser}
          onCloseDockedBrowser={dock.onCloseDockedBrowser}
          onDockPlan={dock.onDockPlan}
          onDockTasks={dock.onDockTasks}
        />
      )}

      {mainView === 'code' && rightSidebarShown && (
        <BuildSidebar
          codeWorkspaceFolder={state.codeWorkspaceFolder}
          contextFiles={state.contextFiles ?? []}
          todos={state.todos ?? []}
          onPickWorkspace={() => void onPickWorkspace('code')}
          sessionName={state.sessionName}
          browserOpen={sidebarBrowserOpen}
          onToggleBrowser={sidebarBrowser.toggle}
          browserCovered={layout.browserCovered}
          browserDocked={dock.browserDocked}
          onDockBrowser={dockBrowser}
          onCloseDockedBrowser={dock.onCloseDockedBrowser}
          onDockPlan={dock.onDockPlan}
        />
      )}
    </div>
  );
}
