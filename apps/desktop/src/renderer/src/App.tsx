import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useSettings } from './hooks/useSettings.js';
import { SettingsPage } from './components/settings/SettingsPage.js';
import { OnboardingFlow } from './components/settings/OnboardingFlow.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { DiagramExportFormat } from '@flexcrew/core/types/diagram.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';
import { useAppNavigation } from './hooks/useAppNavigation.js';
import { useAppCommands } from './hooks/useAppCommands.js';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts.js';
import { useDeepLinks } from './hooks/useDeepLinks.js';
import { AppErrorScreen, AppLoadingScreen, CommandPalette, useTheme } from '@flexcrew/ui';
import { useSessionTitles } from './hooks/useSessionTitles.js';
import { useSessionActions } from './hooks/useSessionActions.js';
import { useMessageBranching } from './hooks/useMessageBranching.js';
import { MessageQueueProvider, useMessageQueue } from '@flexcrew/ui';
import { sendTabFor } from './lib/navigation.js';
import { isSlashCommand, type DesktopQueuedMessage } from './lib/desktopQueue.js';
import { ipcErrorMessage } from './lib/ipcError.js';
import { MessageBranchingProvider } from '@flexcrew/ui';
import { SessionTitlesProvider } from './contexts/SessionTitlesContext.js';
import { usePaletteItems } from './hooks/usePaletteItems.js';
import { sessionTitle } from './lib/sessionTitle.js';
import { useScheduleController } from './hooks/useScheduleController.js';
import { useDataHubSchedules } from './hooks/useDataHubSchedules.js';
import { AppShell } from './layouts/AppShell.js';
import { MainContent } from './pages/MainContent.js';
import { SessionSidebar } from './components/shell/SessionSidebar.js';
import { ShellRail } from './components/shell/ShellRail.js';
import { BudgetPauseBanner } from './components/shell/BudgetPauseBanner.js';
import { SessionNotesBanner } from './components/shell/SessionNotesBanner.js';
import { useStartTask } from './hooks/useStartTask.js';
import { WaitingInbox } from './components/shell/WaitingInbox.js';
import { ChangesPane } from './components/review/ChangesPane.js';
import { useChangesPane } from './hooks/useChangesPane.js';
import { usePullRequest } from './hooks/usePullRequest.js';
import { usePullRequestEvents } from './hooks/usePullRequestEvents.js';
import { useIssuePicker } from './hooks/useIssuePicker.js';
import { useRace } from './hooks/useRace.js';
import { useTimeline } from './hooks/useTimeline.js';
import { TimelineDialog } from './components/timeline/TimelineDialog.js';
import { useWorkspaceDock } from './hooks/useWorkspaceDock.js';
import { WorkspaceDock } from './components/dock/WorkspaceDock.js';
import { FilePane } from './components/dock/FilePane.js';
import { BrowserPane } from './components/dock/BrowserPane.js';
import { PlanPane } from './components/dock/PlanPane.js';
import { TasksPane } from './components/dock/TasksPane.js';
import { TestsPane } from './components/dock/TestsPane.js';
import { PopoutHost } from './components/dock/PopoutHost.js';
import { canPopOut } from './lib/popout.js';
import { PANE_TITLES } from './lib/layout/paneLayout.js';
import { ChatViewPane } from './components/dock/ChatViewPane.js';
import { useChatView } from './hooks/useChatView.js';
import { useBesideChat } from './hooks/useBesideChat.js';
import { writeChatViewChoice } from './lib/layout/chatViewStore.js';
import { TerminalPane } from './components/terminal/TerminalDrawer.js';
import type { PaneId } from './lib/layout/paneLayout.js';
import { RemoteMachinesPanel } from './components/remote/RemoteMachinesPanel.js';
import { SkillRecorderDialog } from './components/skills/SkillRecorderDialog.js';
import { useSkillRecorder } from './hooks/useSkillRecorder.js';
import { RaceDialog } from './components/race/RaceDialog.js';
import { IssuePicker } from './components/review/IssuePicker.js';
import { WorktreeLossDialog } from './components/shell/WorktreeLossDialog.js';
import { useSessionActivity } from './hooks/useSessionActivity.js';
import { ApprovalModal } from './components/modals/ApprovalModal.js';
import { QAModal } from './components/modals/QAModal.js';
import { ScheduleDialog } from './components/schedule/ScheduleDialog.js';
import { useSideChat } from './hooks/useSideChat.js';
import { SideChatLauncherContext } from './components/sideChat/SideChatLauncher.js';
import { SideChatPanel } from './components/sideChat/SideChatPanel.js';
import { FileViewerProvider } from './contexts/FileViewerContext.js';
import { DesktopChatHost } from './components/chat/DesktopChatHost.js';
import { TerminalProvider } from './contexts/TerminalContext.js';
import { modeRunsCommands } from './lib/terminal/terminalView.js';
import { isCallSupportedForMode } from '@flexcrew/core/services/voice/index.js';
import { useCrewWindowState } from './hooks/useCrewWindowState.js';
import { VoiceCallProvider } from './components/voice/VoiceCallProvider.js';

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
const describeSendFailure = (failure: unknown) => ipcErrorMessage(failure, 'The message could not be sent.');

export function App() {
  const agent = useDesktopAgent();
  const dataHub = useDataHubSchedules();
  const settings = useSettings();
  const navigation = useAppNavigation({
    agentMode: agent.state?.agentMode,
    switchSession: agent.switchSession,
    newSession: agent.newSession,
    setMode: agent.setMode,
    clearViewingScheduleRun: agent.clearViewingScheduleRun,
  });
  const messageBranching = useMessageBranching(agent.processing, agent.state?.sessionName);
  const sessionActions = useSessionActions({
    refreshSessions: agent.refreshSessions,
    activeSession: agent.state?.sessionName,
    // The open chat is gone: move to a fresh one rather than leaving the UI on deleted history.
    onActiveDeleted: () => { void navigation.createSession(); },
  });
  // Settings is a full-window page, not a popup. The app stays mounted (hidden) beneath it so
  // running tasks, scroll positions and native browser views survive a visit to settings.
  const settingsPage = settings.open ? <div className="absolute inset-0 z-50 bg-surface-sidebar">
    {settings.onboarding ? (
      <OnboardingFlow snapshot={settings.snapshot} error={settings.error} processing={agent.processing}
        onClose={() => settings.setOpen(false)}
        onSaved={next => { settings.setSnapshot(next); if (!agent.state) void agent.retryInit(); }} onReload={() => void settings.refresh()} />
    ) : (
      <SettingsPage key={settings.initialSection ?? 'default'} initialSection={settings.initialSection} snapshot={settings.snapshot}
        chatHistory={{
          sessions: agent.sessions,
          coworkProjects: agent.state?.coworkProjects ?? [],
          activeSession: agent.state?.sessionName ?? '',
          deleteBlocked: agent.processing,
          pin: sessionActions.pin,
          archive: sessionActions.archive,
          archiveMany: sessionActions.archiveMany,
          removeMany: sessionActions.removeMany,
          // Open the chat in its own mode and leave Settings.
          onOpenChat: (name) => { settings.setOpen(false); navigation.selectSession(name); },
          onImported: agent.refreshSessions,
        }}
        error={settings.error} processing={agent.processing} onClose={() => settings.setOpen(false)}
        onSaved={next => { settings.setSnapshot(next); if (!agent.state) void agent.retryInit(); }} onReload={() => void settings.refresh()} />
    )}
  </div> : null;

  const mode = navigation.mainView in sideChatModes
    ? sideChatModes[navigation.mainView as keyof typeof sideChatModes]
    : undefined;
  const state = agent.state;
  const anchor = mode && state?.agentMode === mode.agent && !state.viewingScheduleRun
    ? { scope: JSON.stringify([mode.agent, state.sessionName, state.projectRoot, state.sideChatGeneration]),
        sessionName: state.sessionName, projectRoot: state.projectRoot }
    : null;
  const sideChat = useSideChat(anchor);
  const { sendMessage, interrupt } = agent;
  const messageQueue = useMessageQueue({
    chatId: state?.sessionName,
    context: sendTabFor(navigation.mainView),
    processing: agent.processing,
    // The agent is waiting on the user, showing a past scheduled run, or lent to a side chat.
    // A chat held at a spending limit keeps its queued messages; they go out after Resume.
    blocked: !!agent.pendingApproval || !!agent.pendingQA || !!state?.viewingScheduleRun || sideChat.anyBusy || !!state?.budgetPause,
    error: agent.error,
    send: useCallback((message: DesktopQueuedMessage) => sendMessage(message.text, message.context, [...message.attachments]), [sendMessage]),
    interrupt,
    isCommand: isSlashCommand,
    describeFailure: describeSendFailure,
  });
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

  const [paletteOpen, setPaletteOpen] = useState(false);
  const activity = useSessionActivity();
  const [inboxOpen, setInboxOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const closeChanges = useCallback(() => setChangesOpen(false), []);
  const sendReview = useCallback((text: string) => messageQueue.submit(text), [messageQueue.submit]);
  const isCodeChat = state?.agentMode === 'build';
  // Panes docked beside the chat (Code and Cowork chats). A docked pane is not also shown as a dialog.
  const dock = useWorkspaceDock(state?.sessionName);
  // Panes moved out of the dock into a window of their own (this session only; a closed window just closes the pane).
  const [popped, setPopped] = useState<PaneId[]>([]);
  const isPopped = useCallback((pane: PaneId) => popped.includes(pane), [popped]);
  const popOut = useCallback((pane: PaneId) => { dock.close(pane); setPopped(current => (current.includes(pane) ? current : [...current, pane])); }, [dock.close]);
  const windowClosed = useCallback((pane: PaneId) => setPopped(current => current.filter(item => item !== pane)), []);
  const dockBack = useCallback((pane: PaneId) => { windowClosed(pane); dock.open(pane); }, [windowClosed, dock.open]);
  /** Bring a pane up: a pane that has its own window is not opened a second time in the dock. */
  const showPane = useCallback((pane: PaneId) => { if (!isPopped(pane)) dock.open(pane); }, [isPopped, dock.open]);
  const dockAvailable = (isCodeChat || state?.agentMode === 'cowork') && (navigation.mainView === 'code' || navigation.mainView === 'cowork');
  // "Docked" also covers a pane in a window of its own: it is shown there, not as a dialog or a drawer as well.
  const changesDocked = dockAvailable && (dock.isOpen('changes') || isPopped('changes'));
  const timelineDocked = dockAvailable && isCodeChat && (dock.isOpen('timeline') || isPopped('timeline'));
  const terminalDocked = dockAvailable && (dock.isOpen('terminal') || isPopped('terminal'));
  const filesDocked = dockAvailable && (dock.isOpen('files') || isPopped('files'));
  const dockTerminal = useCallback(() => dock.open('terminal'), [dock.open]);
  const undockTerminal = useCallback(() => { dock.close('terminal'); windowClosed('terminal'); }, [dock.close, windowClosed]);
  const browserDocked = dockAvailable && dock.isOpen('browser');
  const dockBrowser = useCallback(() => dock.open('browser'), [dock.open]);
  const undockBrowser = useCallback(() => dock.close('browser'), [dock.close]);
  const dockPlan = useCallback(() => showPane('plan'), [showPane]);
  const dockTasks = useCallback(() => showPane('tasks'), [showPane]);
  // "Shown" means in the dock or in its own window: either way the chat beside this one is live.
  const chatDocked = dockAvailable && (dock.isOpen('chat') || isPopped('chat'));
  const chatView = useChatView(state?.sessionName, chatDocked);
  const besideChat = useBesideChat(chatDocked ? chatView.live : null);
  // The chat beside this one was taken (opened here, or shown in its own window): stop showing it.
  const stopShowing = chatView.choose;
  const showingChat = chatDocked ? chatView.live : null;
  useEffect(() => window.agentApi.onBesideTaken(event => { if (event.sessionName === showingChat) stopShowing(null); }), [showingChat, stopShowing]);
  // "Open in app" from a chat window: that chat becomes the open chat here.
  useEffect(() => window.agentApi.onOpenChatInMain(event => { void navigation.selectSession(event.sessionName); }), [navigation.selectSession]);
  // Opening a file brings the file pane up where it is: in the dock, or in its own window (never a second copy).
  const dockFiles = useCallback(() => showPane('files'), [showPane]);
  const changesPane = useChangesPane({ open: changesOpen || changesDocked, sessionName: state?.sessionName, send: sendReview, onClose: closeChanges });
  const pullRequest = usePullRequest({ active: (changesOpen || changesDocked) && isCodeChat, sessionName: state?.sessionName });
  const pullRequestEvents = usePullRequestEvents(state?.sessionName, sendReview);
  const [issuesOpen, setIssuesOpen] = useState(false);
  const closeIssues = useCallback(() => setIssuesOpen(false), []);
  const issuePicker = useIssuePicker({ open: issuesOpen, newSession: agent.newSession, onClose: closeIssues });
  const [timelineOpen, setTimelineOpen] = useState(false);
  const closeTimeline = useCallback(() => setTimelineOpen(false), []);
  const timeline = useTimeline({ open: timelineOpen || timelineDocked, sessionName: state?.sessionName, onForked: navigation.selectSession, onClose: closeTimeline });
  const [skillRecorderOpen, setSkillRecorderOpen] = useState(false);
  const closeSkillRecorder = useCallback(() => setSkillRecorderOpen(false), []);
  const skillRecorder = useSkillRecorder(skillRecorderOpen);
  const [remoteOpen, setRemoteOpen] = useState(false);
  const closeRemote = useCallback(() => setRemoteOpen(false), []);
  const [raceOpen, setRaceOpen] = useState(false);
  const closeRace = useCallback(() => setRaceOpen(false), []);
  const race = useRace({ open: raceOpen, sessionName: state?.sessionName, onOpenChat: navigation.selectSession, onRefreshSessions: agent.refreshSessions });
  const theme = useTheme();
  const titleApi = useSessionTitles(agent.sessions, agent.refreshSessions);
  const { titleFor } = titleApi;
  const voicePrefs = settings.snapshot?.preferences;
  const crewWindow = useCrewWindowState(settings.snapshot?.revision);
  // Whether the full-screen call view covers the app; reported by VoiceCallProvider, which owns
  // the call state so live call updates (levels, captions) never re-render App.
  const [callCovering, setCallCovering] = useState(false);
  const openVoiceSettings = useCallback(() => settings.show('voice'), [settings.show]);
  useGlobalShortcuts();
  useDeepLinks(navigation.selectSession);
  const startTask = useStartTask({ mode: agent.state?.agentMode ?? 'build', newSession: agent.newSession });
  useAppCommands(command => {
    if (command.type === 'open-settings') settings.show(command.section);
    else if (command.type === 'toggle-chats') {
      if (navigation.sessionSidebarOpen) navigation.collapseSessionSidebar(); else navigation.expandSessionSidebar();
    } else if (command.type === 'open-palette') {
      setPaletteOpen(true);
    } else if (command.type === 'toggle-crew') {
      crewWindow.toggle();
    } else if (command.type === 'open-changes') {
      if (!dockAvailable) return;
      // Docked: bring its tab to the front instead of opening a second copy.
      if (changesDocked) dock.open('changes'); else setChangesOpen(true);
      if (command.file) changesPane.show(command.file);
    } else if (command.type === 'open-timeline') {
      if (timelineDocked) dock.open('timeline'); else setTimelineOpen(true);
    } else if (command.type === 'show-chat-beside') {
      if (!dockAvailable) return;
      if (command.chat) { chatView.choose(command.chat); writeChatViewChoice(state?.sessionName, command.chat); }
      showPane('chat');
    } else if (command.type === 'open-pane') {
      if (dockAvailable) showPane(command.pane);
    } else if (command.type === 'reveal-folder') {
      const folder = state?.worktree?.path ?? state?.codeWorkspaceFolder;
      if (isCodeChat && folder) void window.agentApi.showItemInFolder(folder);
    } else if (command.type === 'reset-layout') {
      dock.reset();
      setPopped([]);
    } else if (command.type === 'open-skill-recorder') {
      setSkillRecorderOpen(true);
    } else if (command.type === 'open-remote') {
      setRemoteOpen(true);
    } else if (command.type === 'open-race') {
      setRaceOpen(true);
    } else if (command.type === 'open-issues') {
      setIssuesOpen(true);
    } else if (command.type === 'start-task') {
      void startTask(command);
    }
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

  const coworkProjects = agent.state?.coworkProjects ?? [];
  const chatTitleOf = useCallback((name: string) => titleFor(name, sessionTitle(name, coworkProjects)), [titleFor, coworkProjects]);
  // Palette recents: archived chats are left out, pinned chats come first.
  const paletteSessions = useMemo(
    () => agent.sessions
      .filter(session => !session.archived)
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
      .map(session => ({ name: session.name, title: titleFor(session.name, sessionTitle(session.name, coworkProjects)), pinned: !!session.pinned })),
    [agent.sessions, coworkProjects, titleFor],
  );
  const paletteItems = usePaletteItems({
    sessionNotesBlocked: state?.sessionNotes?.blocked,
    folderToReveal: isCodeChat ? state?.worktree?.path ?? state?.codeWorkspaceFolder ?? undefined : undefined,
    sessions: paletteSessions,
    onSelectSession: navigation.selectSession,
    onNewChat: navigation.createSession,
    onChangeTab: navigation.changeTab,
    onOpenDesign: navigation.openDesign,
    onOpenDiagram: navigation.openDiagram,
    onOpenDatahub: navigation.openDatahub,
    onOpenFinance: navigation.openFinance,
    onNavigatePage: navigateToPage,
    onSetTheme: theme.setPreference,
    voiceCallSupported: isCallSupportedForMode(agent.state?.agentMode),
  });

  // Timeline belongs to Code chats; in a Cowork chat a remembered Timeline pane is simply not shown.
  const dockPanes = dock.panes.filter(pane => (pane !== 'timeline' && pane !== 'tests') || isCodeChat);
  const dockShown = dockAvailable && dockPanes.length > 0;
  // Anything covering the app hides the native browser page; so does a browser tab behind another tab.
  const appCovers = !!agent.pendingApproval || !!agent.pendingQA || schedule.dialogOpen || settings.open || callCovering;
  /** The content of a pane, drawn in the dock or (`inWindow`) in a window of its own. */
  const renderPane = (pane: PaneId, visible: boolean, inWindow = false) => {
    const leave = () => (inWindow ? windowClosed(pane) : dock.close(pane));
    const windowing = canPopOut(pane) ? (inWindow ? { onDockBack: () => dockBack(pane) } : { onPopOut: () => popOut(pane) }) : {};
    if (pane === 'browser') return state?.sessionName ? <BrowserPane sessionName={state.sessionName} covered={appCovers || !visible} onClose={undockBrowser} /> : null;
    if (pane === 'chat') return <ChatViewPane view={chatView} live={besideChat} onOpenChat={navigation.selectSession} onClose={leave} {...windowing} />;
    if (pane === 'tests') return <TestsPane sessionName={state?.sessionName} root={state?.worktree?.enabled ? state.worktree.path : state?.codeWorkspaceFolder} onClose={leave} />;
    if (pane === 'tasks') return <TasksPane visible={visible} onClose={leave} {...windowing} />;
    if (pane === 'plan') return <PlanPane todos={state?.todos ?? []} onClose={leave} {...windowing} />;
    if (pane === 'changes') return <ChangesPane docked open pane={changesPane} pullRequest={isCodeChat ? pullRequest : undefined} busy={agent.processing} onClose={leave} {...windowing} />;
    if (pane === 'timeline') return <TimelineDialog docked open timeline={timeline} busy={agent.processing} onClose={leave} {...windowing} />;
    if (pane === 'terminal') return <TerminalPane onClose={leave} {...windowing} />;
    return <FilePane onClose={leave} {...windowing} />;
  };
  const renderDockPane = (pane: PaneId, visible: boolean) => renderPane(pane, visible);

  if (!agent.ready) return <><AppLoadingScreen />{settingsPage}</>;
  if (!agent.state) return <><AppErrorScreen message={agent.error ?? 'Agent did not initialize.'} onRetry={() => void agent.retryInit()} onOpenSettings={() => settings.show()} />{settingsPage}</>;

  return (
    <VoiceCallProvider
      sessionName={agent.state.sessionName}
      activeModel={agent.state.model ?? ''}
      activeMode={agent.state.agentMode}
      agentProcessing={agent.processing}
      pendingApproval={agent.pendingApproval}
      preferredInputDeviceId={voicePrefs?.voiceInputDeviceId || undefined}
      preferredCameraDeviceId={voicePrefs?.voiceCameraDeviceId || undefined}
      interruptBySpeaking={!!voicePrefs?.voiceInterruptBySpeaking}
      callSummary={voicePrefs?.voiceCallSummary !== false}
      announceChats={voicePrefs?.voiceAnnounceChats !== false}
      chatActivity={activity}
      chatTitle={chatTitleOf}
      pushToTalkKey={voicePrefs?.voicePushToTalkKey ?? 'Alt+Space'}
      inputDeviceId={voicePrefs?.voiceInputDeviceId ?? ''}
      toggleCrew={crewWindow.toggle}
      onInterrupt={agent.interrupt}
      onOpenSettings={openVoiceSettings}
      onCoveringChange={setCallCovering}
      character={crewWindow.character}
      customAvatarDataUrl={crewWindow.customAvatarDataUrl}
      onApprove={agent.approve}
    >
    <SideChatLauncherContext.Provider value={anchor ? sideChat : null}>
      <FileViewerProvider docked={filesDocked} onDock={dockAvailable ? dockFiles : undefined} onShowDocked={dockFiles} sessionName={agent.state.sessionName}>
      <TerminalProvider sessionName={agent.state.sessionName}
        canOpenShell={agent.state.agentMode === 'build' && !agent.state.viewingScheduleRun && !!(agent.state.worktree?.path ?? agent.state.codeWorkspaceFolder)}
        docked={terminalDocked} onDock={dockAvailable ? dockTerminal : undefined} onUndock={undockTerminal}>
      <DesktopChatHost canRunCommands={modeRunsCommands(agent.state.agentMode) && !agent.state.viewingScheduleRun}>
      <SessionTitlesProvider value={titleApi}>
      <MessageBranchingProvider value={messageBranching}>
      <MessageQueueProvider value={messageQueue}>
      <div className="h-full" inert={settings.open}>
      <AppShell
        sidebarDisabled={sideChat.anyBusy}
        sidebar={
          <div className="flex h-full">
            <ShellRail
              mainView={navigation.mainView}
              panelOpen={navigation.sessionSidebarOpen && !compactDock}
              deliverables={agent.state.deliverables}
              schedulesCount={(agent.state.schedules?.length ?? 0) + dataHub.schedules.length}
              onTogglePanel={compactDock ? sideChat.close : navigation.sessionSidebarOpen ? navigation.collapseSessionSidebar : navigation.expandSessionSidebar}
              onShowChats={() => navigation.changeTab(navigation.agentTab)}
              onOpenDesign={navigation.openDesign}
              onOpenDiagram={navigation.openDiagram}
              onOpenDatahub={navigation.openDatahub}
              onOpenFinance={navigation.openFinance}
              onNavigatePage={navigateToPage}
              onOpenSettings={() => settings.show()}
              crewVisible={crewWindow.visible}
              onToggleCrew={crewWindow.toggle}
              waitingCount={activity.waiting.length}
              onOpenInbox={() => setInboxOpen(true)}
            />
            {navigation.sessionSidebarOpen && !compactDock && (
              <SessionSidebar
                sessions={agent.sessions}
                activeSession={agent.state.sessionName}
                coworkProjects={agent.state.coworkProjects}
                activeTab={navigation.mainView === 'finance' ? 'finance' : navigation.activeTab}
                onTabChange={navigation.changeTab}
                onSelect={navigation.selectSession}
                onNew={navigation.createSession}
                activity={activity}
                deleteBlocked={agent.processing}
                onPin={sessionActions.pin}
                onArchive={sessionActions.archive}
                onDelete={sessionActions.remove}
              />
            )}
          </div>
        }
      >
        <MainContent
          mainView={navigation.mainView}
          activeTab={navigation.activeTab}
          isDesignPage={navigation.isDesignPage}
          isDiagramPage={navigation.isDiagramPage}
          isDatahubPage={navigation.isDatahubPage}
          browserCovered={appCovers}
          browserDocked={browserDocked}
          onDockBrowser={dockAvailable ? dockBrowser : undefined}
          onCloseDockedBrowser={undockBrowser}
          onShowDockedBrowser={dockBrowser}
          onDockPlan={dockAvailable ? dockPlan : undefined}
          onDockTasks={dockAvailable ? dockTasks : undefined}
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
          skills={agent.skills}
          scheduleFormProps={schedule.formProps}
          selectedSchedule={schedule.selected}
          scheduleRuns={schedule.runs}
          runsLoading={schedule.runsLoading}
          runningScheduleIds={schedule.runningIds}
          onSend={messageQueue.submit}
          onInterrupt={messageQueue.stop}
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
        {dockShown && <WorkspaceDock layout={dock.layout} panes={dockPanes} onLayout={dock.setLayout} renderPane={renderDockPane} />}
        {mode && sideChat.open && (
          <SideChatPanel chat={sideChat} mode={mode.label} model={agent.state.model}
            mainBusy={agent.processing || (!!agent.state.processing && !sideChat.busy)} />
        )}
      </AppShell>
      </div>
      {settingsPage}
      <ChangesPane open={changesOpen && !changesDocked} pane={changesPane} pullRequest={isCodeChat ? pullRequest : undefined} busy={agent.processing} onClose={closeChanges}
        onDock={dockAvailable ? () => { dock.open('changes'); closeChanges(); } : undefined} />
      {pullRequestEvents.note && (
        <div role="status" className="fixed bottom-6 left-1/2 z-40 flex max-w-[min(92vw,640px)] -translate-x-1/2 items-center gap-3 rounded-xl border border-amber-400/30 bg-surface-menu px-4 py-2.5 text-xs text-white shadow-xl">
          <span className="min-w-0 flex-1">{pullRequestEvents.note}</span>
          <button type="button" onClick={pullRequestEvents.dismiss} className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs text-white hover:bg-white/[0.12]">OK</button>
        </div>
      )}
      <IssuePicker open={issuesOpen} picker={issuePicker} onClose={closeIssues} />
      <SkillRecorderDialog open={skillRecorderOpen} recorder={skillRecorder} onClose={closeSkillRecorder} />
      <RemoteMachinesPanel open={remoteOpen} onClose={closeRemote} startChat={agent.startRemoteChat} />
      <RaceDialog open={raceOpen} race={race} onClose={closeRace} />
      <TimelineDialog open={timelineOpen && !timelineDocked} timeline={timeline} busy={agent.processing} onClose={closeTimeline}
        onDock={dockAvailable && isCodeChat ? () => { dock.open('timeline'); closeTimeline(); } : undefined} />
      {dockAvailable && popped.map(pane => (
        <PopoutHost key={pane} title={`FlexCrew · ${PANE_TITLES[pane]}`} onClosed={() => windowClosed(pane)}>{renderPane(pane, true, true)}</PopoutHost>
      ))}
      <BudgetPauseBanner pause={agent.state.budgetPause} sessionName={agent.state.sessionName} />
      <SessionNotesBanner notes={agent.state.sessionNotes?.notes ?? []} />
      <WorktreeLossDialog pending={sessionActions.worktreeLoss.pending} busy={sessionActions.worktreeLoss.busy} error={sessionActions.worktreeLoss.error}
        onConfirm={() => void sessionActions.worktreeLoss.confirm()} onKeep={sessionActions.worktreeLoss.keep} />
      <WaitingInbox open={inboxOpen} activity={activity} onClose={() => setInboxOpen(false)} onOpenChat={navigation.selectSession}
        titleFor={name => titleFor(name, sessionTitle(name, coworkProjects))} />
      <CommandPalette open={paletteOpen} items={paletteItems} onClose={() => setPaletteOpen(false)} />

      <ScheduleDialog
        open={schedule.dialogOpen}
        onOpenChange={schedule.setDialogOpen}
        {...schedule.formProps}
        onSave={schedule.save}
      />

      {/* While the full-screen call view is open it shows the approval inline instead (one approval UI at a time). */}
      {agent.pendingApproval && !callCovering && (
        <ApprovalModal approval={agent.pendingApproval} onApprove={agent.approve} />
      )}

      {agent.pendingQA && (
        <QAModal qa={agent.pendingQA} onSubmit={agent.submitQA} onCancel={agent.cancelQA} />
      )}
      </MessageQueueProvider>
      </MessageBranchingProvider>
      </SessionTitlesProvider>
      </DesktopChatHost>
      </TerminalProvider>
      </FileViewerProvider>
    </SideChatLauncherContext.Provider>
    </VoiceCallProvider>
  );
}
