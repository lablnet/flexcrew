import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSettings } from './hooks/useSettings.js';
import { SettingsPage } from './components/settings/SettingsPage.js';
import { OnboardingFlow } from './components/settings/OnboardingFlow.js';
import type { DesignExportFormat } from '@flexcrew/core/types/design.js';
import type { DiagramExportFormat } from '@flexcrew/core/types/diagram.js';
import { useDesktopAgent } from './hooks/useDesktopAgent.js';
import { useAppNavigation } from './hooks/useAppNavigation.js';
import { useOverlayFlags } from './hooks/useOverlayFlags.js';
import { useWorkspaceCommands } from './hooks/useWorkspaceCommands.js';
import { useWorkspacePopouts } from './hooks/useWorkspacePopouts.js';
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
import { InlinePromptsProvider } from './contexts/InlinePromptsContext.js';
import { usePendingPrompts } from './hooks/usePendingPrompts.js';
import { ScheduleDialog } from './components/schedule/ScheduleDialog.js';
import { useSideChat } from './hooks/useSideChat.js';
import { SideChatLauncherContext } from './components/sideChat/SideChatLauncher.js';
import { SideChatPanel } from './components/sideChat/SideChatPanel.js';
import { mainChatTakesFiles } from './lib/sideChat.js';
import { sidePanelLayout } from './lib/layout/sidePanels.js';
import { useWindowWidth } from './hooks/useWindowWidth.js';
import { useRailLabels } from './hooks/useRailLabels.js';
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

const describeSendFailure = (failure: unknown) => ipcErrorMessage(failure, 'The message could not be sent.');

/** The dialogs and overlays of the shell that are only open or closed. */
const OVERLAY_NAMES = ['palette', 'inbox', 'changes', 'issues', 'timeline', 'skillRecorder', 'remote', 'race'] as const;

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
  const windowWidth = useWindowWidth();
  const [railWide] = useRailLabels();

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

  // Dialogs and overlays: one open/closed flag each, with stable open and close callbacks.
  const overlays = useOverlayFlags(OVERLAY_NAMES);
  const { changes: changesOpen, issues: issuesOpen, timeline: timelineOpen, skillRecorder: skillRecorderOpen, remote: remoteOpen, race: raceOpen, palette: paletteOpen, inbox: inboxOpen } = overlays.flags;
  const { changes: closeChanges, issues: closeIssues, timeline: closeTimeline, skillRecorder: closeSkillRecorder, remote: closeRemote, race: closeRace } = overlays.close;
  const activity = useSessionActivity();
  const sendReview = useCallback((text: string) => messageQueue.submit(text), [messageQueue.submit]);
  const isCodeChat = state?.agentMode === 'build';
  // Panes docked beside the chat (Code and Cowork chats). A docked pane is not also shown as a dialog.
  const dock = useWorkspaceDock(state?.sessionName);
  // Panes moved out of the dock into a window of their own (this session only; a closed window just closes the pane).
  const { popped, isPopped, popOut, windowClosed, dockBack, showPane, closeAllWindows } = useWorkspacePopouts(dock);
  // The open chat can have a dock (Code and Cowork chats); it is on screen only while that chat's page is.
  const dockChat = isCodeChat || state?.agentMode === 'cowork';
  const dockAvailable = dockChat && (navigation.mainView === 'code' || navigation.mainView === 'cowork');
  // A pane stays in the dock while another page of the same chat is in front (the dock is only hidden then,
  // so a docked file keeps its unsaved text); a pane in a window of its own exists only with the chat's page.
  const inDock = (pane: PaneId) => (dockChat && dock.isOpen(pane)) || (dockAvailable && isPopped(pane));
  // "Docked" also covers a pane in a window of its own: it is shown there, not as a dialog or a drawer as well.
  const changesDocked = inDock('changes');
  const timelineDocked = isCodeChat && inDock('timeline');
  const terminalDocked = inDock('terminal');
  const filesDocked = inDock('files');
  const dockTerminal = useCallback(() => dock.open('terminal'), [dock.open]);
  const undockTerminal = useCallback(() => { dock.close('terminal'); windowClosed('terminal'); }, [dock.close, windowClosed]);
  const browserDocked = dockChat && dock.isOpen('browser');
  const dockBrowser = useCallback(() => dock.open('browser'), [dock.open]);
  const undockBrowser = useCallback(() => dock.close('browser'), [dock.close]);
  const dockPlan = useCallback(() => showPane('plan'), [showPane]);
  const dockTasks = useCallback(() => showPane('tasks'), [showPane]);
  // "Shown" means in the dock or in its own window: either way the chat beside this one is live.
  const chatDocked = inDock('chat');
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
  const issuePicker = useIssuePicker({ open: issuesOpen, newSession: agent.newSession, onClose: closeIssues });
  const timeline = useTimeline({ open: timelineOpen || timelineDocked, sessionName: state?.sessionName, onForked: navigation.selectSession, onClose: closeTimeline });
  const skillRecorder = useSkillRecorder(skillRecorderOpen);
  const race = useRace({ open: raceOpen, sessionName: state?.sessionName, onOpenChat: navigation.selectSession, onRefreshSessions: agent.refreshSessions });
  const theme = useTheme();
  const titleApi = useSessionTitles(agent.sessions, agent.refreshSessions);
  const { titleFor } = titleApi;
  const voicePrefs = settings.snapshot?.preferences;
  const crewWindow = useCrewWindowState(settings.snapshot?.revision);
  // Whether the full-screen call view covers the app; reported by VoiceCallProvider, which owns
  // the call state so live call updates (levels, captions) never re-render App.
  const [callCovering, setCallCovering] = useState(false);
  // The Files page covers the app like Settings (it is drawn by FileViewerProvider).
  const [filesPageShown, setFilesPageShown] = useState(false);
  // The browser is open in the right sidebar (reported by MainContent), so that sidebar must fit.
  const [sidebarBrowserOpen, setSidebarBrowserOpen] = useState(false);
  const openVoiceSettings = useCallback(() => settings.show('voice'), [settings.show]);
  useGlobalShortcuts();
  useDeepLinks(navigation.selectSession);
  const startTask = useStartTask({ mode: agent.state?.agentMode ?? 'build', newSession: agent.newSession });
  useWorkspaceCommands({
    sessionName: state?.sessionName,
    dockAvailable,
    isCodeChat,
    changesDocked,
    timelineDocked,
    worktreeFolder: state?.worktree?.path ?? state?.codeWorkspaceFolder ?? undefined,
    showSettings: settings.show,
    toggleChats: () => { if (navigation.sessionSidebarOpen) navigation.collapseSessionSidebar(); else navigation.expandSessionSidebar(); },
    openPalette: overlays.open.palette,
    toggleCrew: crewWindow.toggle,
    openDockPane: dock.open,
    showPane,
    resetLayout: () => { dock.reset(); closeAllWindows(); },
    showChangesFile: changesPane.show,
    chooseChatBeside: chatView.choose,
    startTask: command => { void startTask(command); },
    open: { changes: overlays.open.changes, timeline: overlays.open.timeline, skillRecorder: overlays.open.skillRecorder, remote: overlays.open.remote, race: overlays.open.race, issues: overlays.open.issues },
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
  // Mounted for as long as the chat has docked panes; hidden (never unmounted) while it is not on screen.
  const dockMounted = dockChat && dockPanes.length > 0;
  // What fits beside the chat at this width (`lib/layout/sidePanels.ts`): the chat list and the right sidebar give way.
  const panels = sidePanelLayout({ windowWidth, railWide, listOpen: navigation.sessionSidebarOpen, sideChatOpen: sideChat.open, dockShown, sidebarBrowserOpen });
  // The list is wanted but there is no room: its toggle closes Side Chat to make room, or closes the list.
  const listCrowdedOut = navigation.sessionSidebarOpen && !panels.showChatList;
  // Anything covering the app hides the native browser page; so does a browser tab behind another tab.
  // Approvals and questions show inside the conversation that asked; a dialog only when it is not on screen.
  const prompts = usePendingPrompts({
    approval: agent.pendingApproval, qa: agent.pendingQA,
    approve: agent.approve, submitQA: agent.submitQA, cancelQA: agent.cancelQA,
    covered: settings.open || filesPageShown, inCall: callCovering, sideChatTab: sideChat.open ? sideChat.activeTabId ?? null : null,
  });
  const appCovers = !!prompts.dialogApproval || !!prompts.dialogQA || schedule.dialogOpen || settings.open || callCovering || filesPageShown;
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
      <FileViewerProvider docked={filesDocked} onDock={dockAvailable ? dockFiles : undefined} onShowDocked={dockFiles} sessionName={agent.state.sessionName} onPageShownChange={setFilesPageShown} pageCovered={settings.open || callCovering}>
      <TerminalProvider sessionName={agent.state.sessionName}
        canOpenShell={agent.state.agentMode === 'build' && !agent.state.viewingScheduleRun && !!(agent.state.worktree?.path ?? agent.state.codeWorkspaceFolder)}
        docked={terminalDocked} onDock={dockAvailable ? dockTerminal : undefined} onUndock={undockTerminal}>
      <DesktopChatHost canRunCommands={modeRunsCommands(agent.state.agentMode) && !agent.state.viewingScheduleRun}>
      <SessionTitlesProvider value={titleApi}>
      <InlinePromptsProvider value={prompts.inline}>
      <MessageBranchingProvider value={messageBranching}>
      <MessageQueueProvider value={messageQueue}>
      <div className="h-full" inert={settings.open || filesPageShown}>
      <AppShell
        sidebarDisabled={sideChat.anyBusy}
        sidebar={
          <div className="flex h-full">
            <ShellRail
              mainView={navigation.mainView}
              panelOpen={panels.showChatList}
              deliverables={agent.state.deliverables}
              schedulesCount={(agent.state.schedules?.length ?? 0) + dataHub.schedules.length}
              onTogglePanel={listCrowdedOut && sideChat.open ? sideChat.close : navigation.sessionSidebarOpen ? navigation.collapseSessionSidebar : navigation.expandSessionSidebar}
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
              onOpenInbox={overlays.open.inbox}
            />
            {panels.showChatList && (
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
          showRightSidebar={panels.showRightSidebar}
          onSidebarBrowserChange={setSidebarBrowserOpen}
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
        {dockMounted && <WorkspaceDock hidden={!dockShown || !panels.showDock} layout={dock.layout} panes={dockPanes} onLayout={dock.setLayout} renderPane={renderDockPane} />}
        {mode && sideChat.open && (
          <SideChatPanel chat={sideChat} mode={mode.label} model={agent.state.model}
            mainBusy={agent.processing || (!!agent.state.processing && !sideChat.busy)} sessionName={agent.state.sessionName ?? ''}
            mainTakesFiles={mainChatTakesFiles(agent.state.agentMode)} />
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
      <WaitingInbox open={inboxOpen} activity={activity} onClose={overlays.close.inbox} onOpenChat={navigation.selectSession}
        titleFor={name => titleFor(name, sessionTitle(name, coworkProjects))} />
      <CommandPalette open={paletteOpen} items={paletteItems} onClose={overlays.close.palette} />

      <ScheduleDialog
        open={schedule.dialogOpen}
        onOpenChange={schedule.setDialogOpen}
        {...schedule.formProps}
        onSave={schedule.save}
      />

      {/* Only when the conversation that asked is not on screen; the call view shows approvals itself. */}
      {prompts.dialogApproval && (
        <ApprovalModal approval={prompts.dialogApproval} onApprove={agent.approve} />
      )}

      {prompts.dialogQA && (
        <QAModal qa={prompts.dialogQA} onSubmit={agent.submitQA} onCancel={agent.cancelQA} progress={prompts.progress} />
      )}
      </MessageQueueProvider>
      </MessageBranchingProvider>
      </InlinePromptsProvider>
      </SessionTitlesProvider>
      </DesktopChatHost>
      </TerminalProvider>
      </FileViewerProvider>
    </SideChatLauncherContext.Provider>
    </VoiceCallProvider>
  );
}
