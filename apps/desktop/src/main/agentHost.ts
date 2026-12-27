import { skillInfoForRole } from '@flexcrew/core/services/skills/SkillAccess.js';
import { createDesktopWorkspaces } from './agentHost/workspaces.js';
import { createDesktopSession } from './agentHost/session.js';
import { createDesktopTurns } from './agentHost/turns.js';
import { createSideChat } from './agentHost/sideChat.js';
import { createDesktopSchedules } from './agentHost/schedules.js';
import { buildAgentState as projectAgentState } from './agentHost/state.js';
import { applyRolePolicy } from '@flexcrew/core/agent/roles.js';
import { bindFinanceWorkspace, clearFinanceWorkspace } from '@flexcrew/core/services/finance/context.js';
import { desktopSettings } from './settings/settingsService.js';
import { getFinanceStore } from '@flexcrew/core/services/finance/store.js';
import { subscribeSubagentChanges } from '@flexcrew/core/services/agent/subagentRegistry.js';
import { forgetBackgroundWork, hasBackgroundWork, pendingFinishedWork, restoreFinishedWork, stopAllBackgroundWork, stopBackgroundWork, stopBackgroundWorkFor, subscribeFinishedWork, takeFinishedWork, wakeMessage } from '@flexcrew/core/services/agent/backgroundWork.js';
import { forgetSpecialists } from '@flexcrew/core/services/agent/subagentSessions.js';
import { createBackgroundWake } from './agentHost/backgroundWake.js';
import { cancelWakeUp, cancelWakeUpsFor } from '@flexcrew/core/services/agent/wakeUps.js';
import { assertOpenChat } from './ipc/openChatGuard.js';
import type { ChatMemory, MemoryScope, ScopedMemoryNote } from '@flexcrew/core/services/memory/agentMemory.js';
import { browseCodeIndex, codeIndexGloballyEnabled, controlCodeIndex, parseCodeIndexAction, searchCodeIndex, syncCodeIndexSettings, watchCodeIndex } from '@flexcrew/core/services/codeIndex/runtime.js';
import type { CodeIndexStatus } from '@flexcrew/core/services/codeIndex/types.js';
import { chatMemoryOf } from '@flexcrew/core/services/memory/chatMemoryAccess.js';
import { inheritedConversation } from '@flexcrew/core/services/sessions/inheritedConversation.js';
import { listSavedRules, removeSavedRule, type SavedRule } from '@flexcrew/core/services/agent/savedRules.js';
import { loadPermissionRules, savePermissionRules } from '@flexcrew/core/services/agent/permissionRules.js';
import { listSpecialistBranches, removeSpecialistBranch, type SpecialistBranch } from '@flexcrew/core/services/worktree/specialistWorktree.js';
import { describeWorktreeLoss } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import type { ChatMessage,DesktopAgentState,SkillInfo,SlashCommandInfo } from '../shared/types.js';
import { createSkillRegistry } from '@flexcrew/core';
import type { deserializeMessages } from '@flexcrew/core/services/session/messageSerializer.js';
import { ExternalTurnWriter, findExternalInsertIndex, type ExternalTurn, type ExternalTurnResult } from '@flexcrew/core/agent/lifecycle/externalTurns.js';
import {
setCoworkPermissionMode
} from '@flexcrew/core/services/cowork/coworkPrefsStore.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { removeStagedAttachments } from '@flexcrew/core/services/attachment/attachmentStore.js';
import { canResearch } from '@flexcrew/core/services/research/researchMode.js';
import { normalizePermissionMode } from '@flexcrew/core/services/agent/approvalPolicy.js';
import { onPermissionModeChange } from '@flexcrew/core/services/agent/permissionMode.js';
import { RATE_LIMIT_WAIT_MESSAGE } from '@flexcrew/core/services/llm/providerLimiter.js';
import { onSessionRuntimeChange, raiseReachedLimit, sessionRuntimes, sessionUsageUsd, setSessionCostCap } from './agentHost/sessionRuntimes.js';
import { SessionHostRegistry } from './agentHost/sessionHostRegistry.js';
import { createActivityPublisher } from './agentHost/activityPublisher.js';
import { approvalOwner, waitingApprovals as waitingApprovalsOf } from './agentHost/approvalOwners.js';
import { buildSessionActivity, type SessionActivity } from '../shared/sessionActivity.js';
import { describeBudgetBreach } from '@flexcrew/core/services/budget/usageBudget.js';
import { useAsFallbackAgent } from '@flexcrew/core/agent/processFallbacks.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { Notification } from 'electron';
import { openExternalSafe } from './safeExternal.js';
import { askWithModel } from '@flexcrew/core/services/agent/safetyCheck.js';
import type { DesktopHost, SessionModule, TurnModule } from './agentHost/hostTypes.js';
import { createSecondaryChats } from './agentHost/secondaryChats.js';
import { assertChatName } from '../shared/chatName.js';
import { clearAutoDecisions } from '@flexcrew/core/services/agent/autoClassifier.js';
import { createPostTurnHooks } from './agentHost/postTurnHooks.js';
import { createFolderFromMessage } from './agentHost/folderFromMessage.js';
import { createChatModel } from '@flexcrew/core/llm/factory.js';
import { createAutomaticChatTitles } from '@flexcrew/core/services/session/automaticChatTitle.js';
import { extractTextContent } from '@flexcrew/core/utils/messageContent.js';
import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { getCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import { WorktreeIndex } from '@flexcrew/core/services/worktree/worktreeIndex.js';
import type { WorktreeWork } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import { createWorktreeHost } from './worktrees/worktreeHost.js';
import { createSessionNotesHost } from './sessions/sessionNotesHost.js';
import { createNestedSessionHost } from './sessions/nestedSessionHost.js';
import { createChatForker } from './sessions/chatFork.js';
import { setNestedSessionStarter } from '@flexcrew/core/services/sessions/nestedSession.js';
import { recentTranscript } from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { createRemoteChats } from './remote/remoteChats.js';
import { chatTurnEnded } from './sync/chatSyncEvents.js';
import { createServerMachines } from './server/serverMachines.js';
import { removedSecrets } from './server/removedSecrets.js';
import { setServerMachines } from '@flexcrew/core/services/server/machines.js';
import { homeFolderOf } from '@flexcrew/core/services/server/machineHome.js';
import { serverShellForConnection } from '@flexcrew/core/services/server/serverShell.js';
import { remoteHost } from './remote/remoteHost.js';
import { createPullRequestHost } from './git/pullRequestHost.js';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';
import type { GitHostKind } from '@flexcrew/core/services/git/gitHost.js';
import { startPullRequestMonitor } from './git/prMonitor.js';
import { createChatPullRequestsHost } from './git/chatPullRequestsHost.js';
import { createChatRepositoryResolver } from './git/chatRepository.js';
import { ChatPullRequestStore } from '@flexcrew/core/services/git/chatPullRequestStore.js';
import { setChatPullRequestsPort } from '@flexcrew/core/services/git/chatPullRequestsPort.js';
import { createIssueHost } from './git/issueHost.js';
import { createRaceHost } from './race/raceHost.js';
import { createVoiceTaskHost } from './voice/voiceTaskHost.js';
import { createTimelineHost } from './timeline/timelineHost.js';
import { createTriggeredRuns } from './schedules/triggeredRuns.js';
import { AUTOMATION_LIMITS, AutomationStore, type ScheduleAutomation } from '@flexcrew/core/services/schedule/automation.js';
import { MAX_SNAPSHOTS } from '@flexcrew/core/services/agent/editSnapshotStore.js';
import { lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { createChatPlaces } from './sessions/chatPlacesRuntime.js';
import type { ChatPlaces } from '../shared/chatPlaces.js';
import { getStorageProvider } from '@flexcrew/core';
import { getRemoteTestRunManager, getTestRunManager } from '@flexcrew/core/services/testing/runtime.js';
import { nodeRemoteExec } from '@flexcrew/core/services/remote/remoteExec.js';
import { readRemoteTestCommands } from './tests/remoteTestCommands.js';
import { lastTestCounts } from '@flexcrew/core/services/testing/testReports.js';
import { RaceStore } from '@flexcrew/core/services/race/raceGroup.js';
import { ChatModelStore, withChatModel } from '@flexcrew/core/services/settings/chatModel.js';
import { canUseWorktree, findSessionWorktree } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import { gitChanges } from '@flexcrew/core/services/review/changes.js';
import { freshSessionName } from '@flexcrew/core/utils/sessionNames.js';
import { gitHostTokens } from './git/gitHostTokensRuntime.js';
import { gitHostAdapter, nodeCliRunner } from '@flexcrew/core/services/git/runtime.js';
import { SessionInbox, setSessionDirectory } from '@flexcrew/core/services/sessions/sessionDirectory.js';
import { localRepoAccess, remoteRepoAccess, type RepoAccess } from '@flexcrew/core/services/remote/repoAccess.js';
import { createRemoteCliRunner } from '@flexcrew/core/services/git/adapters/remoteCli.js';
import { spawnSyncRemote } from '@flexcrew/core/services/remote/remoteIo.js';
import { sshOptionsFor } from '@flexcrew/core/services/remote/askpass.js';
import type { RemoteConnection } from '@flexcrew/core/services/remote/connection.js';
import { revertFileChange, sessionChanges, type FileChange, type RevertResult, type SessionChanges } from '@flexcrew/core/services/review/changes.js';
import type { WorktreeCleanupResult } from '../shared/types/worktree.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { pickDirectoryWithParent } from './dialogUtils.js';
import { voicePresenceBus } from './voice/presenceBus.js';
import { focusPrimaryWindow, getPrimaryWindow, sendToPrimaryWindow } from './windowRegistry.js';
import { chatWindows } from './chatWindows/chatWindow.js';
import { TURN_ALREADY_RUNNING } from '../shared/turnErrors.js';

/** Whether a turn, side chat, scheduled run or settings reload is in progress. */
export function isHostBusy(): boolean {
  // A chat working in the background, beside the open one or in a window is a task in progress too.
  return turns.processing || turns.sideTurnActive || schedules.hasActiveRuns || settingsReloading || hosts.running().length > 0;
}

export function assertSettingsIdle(): void {
  // Background chats count too: a settings reload rebuilds models and connectors under them.
  if (hosts.running().length > 0 || schedules.hasActiveRuns || settingsReloading) throw new Error('Wait for the current task or settings update to finish before changing settings.');
}

/** A restart ends everything, including a side chat that settings changes alone would not interrupt. */
export function assertRestartIdle(): void {
  if (isHostBusy()) throw new Error('Finish or stop all running chats and tasks before restarting to apply privacy changes.');
}

/** Keep VM probes from racing active turns, scheduled jobs, or provider/workspace changes. */
export async function withSettingsRuntimeCheck<T>(action: () => Promise<T>): Promise<T> {
  assertSettingsIdle();
  settingsReloading = true;
  try { return await action(); }
  finally { settingsReloading = false; }
}

export function prepareProviderSettings(): (() => void) | undefined {
  assertSettingsIdle();
  if (!agentSession.boot || !agentSession.config) return;
  const { model, contextWindow, agentMode: _defaultMode, ...options } = desktopSettings.agentConfig(agentSession.config.projectRoot);
  // A private chat stays private: enabling history must not save earlier private turns retroactively.
  if (!agentSession.config.persistHistory) options.persistHistory = false;
  // A chat with its own model keeps it when Settings change; every other chat follows the default.
  const merged = withChatModel({ ...agentSession.config, ...options, model, contextWindow }, desktopSettings.store.read(), chatModels.get(agentSession.config.sessionName || 'default'));
  const effective = applyRolePolicy(agentSession.boot.agent.role, merged);
  if (agentSession.config.coworkProjectId) effective.appendSystemPrompt = agentSession.config.appendSystemPrompt;
  const activate = agentSession.boot.agent.prepareModelUpdate(effective);
  return () => { activate(); agentSession.config = effective; };
}

export function publishSettingsState(): void {
  const openCodeWs = agentSession.config?.agentMode === 'build' ? agentSession.boot?.agent.workspace : undefined;
  void syncCodeIndexSettings()
    .then(() => (openCodeWs && codeIndexGloballyEnabled() ? controlCodeIndex(openCodeWs, 'status') : undefined))
    .catch(() => undefined);
  pushState();
}

export function getIntegrationRuntime() {
  return agentSession.boot;
}

export async function reloadSettingsIntegrations(): Promise<void> {
  assertSettingsIdle();
  if (!agentSession.boot) return;
  settingsReloading = true;
  try {
    agentSession.boot.pluginHost.manager.setExtraDirs(desktopSettings.store.read().pluginDirs);
    await agentSession.boot.pluginHost.reload(agentSession.boot.agent);
    agentSession.boot.mcpHost.startBackground();
    agentSession.boot.mcpHost.applyAvailableTools(agentSession.boot.agent);
    pushState();
  } finally { settingsReloading = false; }
}

export type { ChatMessage, DesktopAgentState };

/**
 * One live agent per chat that needs one. The open chat's host is `hosts.active`; a chat that is
 * still working when another is opened keeps its own host and runs on in the background
 * (`sessionHostRegistry.ts` has the rules). `agentSession` and `turns` below always mean the open
 * chat's, so the rest of this file reads as it did with a single agent.
 */

/** Modes whose chats can work in the background. Design and Diagram bind their canvas to the tool
 * call (`DesignCanvasStore.run`), Finance binds its workspace per chat and DataHub works on its page
 * out of view (`createAgentBrowserBridge`), so every chat kind keeps nothing process-wide. */
const BACKGROUND_MODES: ReadonlySet<AgentMode> = new Set<AgentMode>(['build', 'cowork', 'chat', 'design', 'diagram', 'finance', 'datahub']);
const lastSessions: Partial<Record<AgentMode, string>> = {};
/** Incognito chats of this run. Kept in memory only, so none survives a restart (core `services/session/incognito.ts`). */
const incognitoChats = new Set<string>();
/** Chats the user turned Research on for (memory only; it stays on until turned off). */
const researchChats = new Set<string>();

function createHost(): DesktopHost {
  const host = {
    sessionName: () => host.session.config?.sessionName,
    processing: () => host.turns.processing,
    canPark: () =>
      BACKGROUND_MODES.has(host.session.config?.agentMode ?? 'build') &&
      // A side chat and a scheduled run each use something only one chat can hold. A local CLI turn
      // does not: its tool bridge, approvals and process belong to its own chat, so it keeps running
      // in the background like any other chat.
      !host.turns.sideTurnActive && !schedules.hasActiveRuns && !settingsReloading &&
      // An incognito chat ends when it is left; it never works out of sight.
      !host.session.config?.incognito,
    backgroundWork: () => {
      const name = host.sessionName();
      return !!name && (hasBackgroundWork(name) || backgroundWake.holdsHost(name));
    },
    stop: () => {
      host.turns.interruptAgent();
      // A host that is released cannot answer its specialists' approvals: they stop with it.
      const name = host.sessionName();
      if (name) stopBackgroundWorkFor(name);
    },
    dispose: () => host.session.disposeBoot(),
  } as DesktopHost;
  // The open chat's state goes to the window; the chat shown beside it has its own push.
  const pushIfOpen = () => { if (hosts.isActive(host)) pushState(); else if (hosts.isBeside(host)) pushBesideState(host); else if (hosts.isDetached(host)) pushWindowState(host); };
  host.session = createDesktopSession({
    readState, pushState: pushIfOpen,
    isProcessing: () => host.turns.processing,
    isLocalToolTurn: () => host.turns.localToolTurn,
    isSideTurnActive: () => host.turns.sideTurnActive,
    clearSideChat: () => sideChat.clear(),
    isReloadingSettings: () => settingsReloading,
    setIdle: () => host.turns.setIdle(),
    interruptAgent: () => host.turns.interruptAgent(),
    resetInteractions: root => host.turns.resetInteractions(root),
    resetScheduleView: () => schedules.resetView(),
    startSchedules: () => schedules.start(),
    stopSchedules: () => schedules.stop(),
    selectCoworkProject: id => workspaces.selectCoworkProject(id),
    lastSessions,
    canContinueInBackground: () => host.canPark(),
    incognito: incognitoChats,
    leftIncognito: name => forgetIncognitoChat(host, name),
    isResearchOn: name => researchChats.has(name),
    resolveCodeFolder: (name, fallback) => worktrees.resolveFolder(name, fallback),
    chatFolder: name => chatPlaces.folderToRestore(name),
    withRemote: config => remoteChats.resolve(config.sessionName || 'default'),
    withChatModel: config => withChatModel(config, desktopSettings.store.read(), chatModels.get(config.sessionName || 'default')),
    routeInit: (_self, args) => routeInit(host, args),
    isBeside: () => hosts.isBeside(host) || hosts.isDetached(host),
  });
  host.turns = createDesktopTurns({
    onFirstMessage: (text, agent) => {
      const sessionName = agent.config.sessionName || 'default';
      void automaticChatTitles.generate({
        sessionName, text, model: agent.config.model, persistHistory: agent.config.persistHistory !== false,
        readTitle: async () => (await host.session.listSessions()).find(item => item.name === sessionName)?.title ?? null,
        saveTitle: async title => {
          const saved = await host.session.renameSession(sessionName, title);
          if (saved) {
            emit('agent:session-title-changed', { sessionName, title });
            chatWindows.setTitle(sessionName, title);
          }
          return saved;
        },
        ask: async (model, prompt) => {
          const llm = createChatModel({ ...agent.config, temperature: 1, stream: false, maxTokens: 1024, appendSystemPrompt: '' }, model);
          const reply = await llm.invoke([{ role: 'user', content: prompt }], { signal: AbortSignal.timeout(15_000) });
          return extractTextContent(reply.content);
        },
      });
    },
    session: host.session,
    emit: (channel, payload) => hostEmit(host, channel, payload),
    pushState: pushIfOpen,
    hasWorkspaceFolder: mode => workspaces.hasWorkspaceFolder(mode),
    isReloadingSettings: () => settingsReloading,
    isSecondary: () => hosts.isBeside(host) || hosts.isDetached(host),
    trackTurn: work => externalTurns.track(work),
    // A command or connector tool that opened a pull request links it to the chat (never blocks the turn).
    onToolResult: call => { void chatPullRequests.noteToolResult(call); },
  });
  return host;
}

const hosts: SessionHostRegistry<DesktopHost> = new SessionHostRegistry<DesktopHost>({
  create: createHost,
  maxRunning: () => desktopSettings.store.read().preferences.maxRunningSessions,
  onChange: () => publishSessionActivity(),
});

/** A stand-in that always forwards to the open chat's module. */
function ofOpenChat<T extends object>(pick: () => T): T {
  return new Proxy({} as T, {
    get: (_target, key) => Reflect.get(pick(), key),
    set: (_target, key, value) => Reflect.set(pick(), key, value),
    has: (_target, key) => Reflect.has(pick(), key),
  });
}
const agentSession = ofOpenChat<SessionModule>(() => hosts.active.session);
const turns = ofOpenChat<TurnModule>(() => hosts.active.turns);

/**
 * A request to show another chat (`initAgent` with a chat name). When the open chat is working, or
 * the requested chat is working in the background, the registry decides which host shows it;
 * otherwise the host loads the chat itself, exactly as before.
 */
function routeInit(host: DesktopHost, args: Parameters<SessionModule['initAgent']>): Promise<DesktopAgentState> | undefined {
  const sessionName = args[1];
  if (!sessionName || !hosts.isActive(host) || sessionName === host.sessionName()) return undefined;
  // A chat shown in its own window is not opened a second time: bring its window forward.
  if (hosts.isDetachedName(sessionName)) {
    chatWindows.focus(sessionName);
    return Promise.resolve(readState());
  }
  if (!hosts.isBusy(host) && !hosts.find(sessionName)) return undefined;
  let opened: { host: DesktopHost; reused: boolean };
  const fromBeside = hosts.besideName() === sessionName;
  try {
    opened = hosts.open(sessionName);
  } catch {
    // This chat cannot work in the background: keep the earlier behaviour for it.
    return undefined;
  }
  if (fromBeside) besideTaken(sessionName);
  if (opened.reused) {
    showHost(opened.host);
    return Promise.resolve(readState());
  }
  return opened.host.session.initAgent(...args);
}

/** A host became the open chat again: point shared fallbacks at it and show where it stands. */
function showHost(host: DesktopHost): void {
  const agent = host.session.boot?.agent;
  // The window missed what this chat's turn did while another chat was shown: its state carries that for a moment.
  host.turns.markShown();
  host.turns.installHandlers();
  // Code that runs without a tool-call context falls back to this chat's agent.
  if (agent) useAsFallbackAgent(agent);
  pushState();
  emit('agent:processing', { processing: host.processing(), status: host.processing() ? 'working...' : undefined });
  host.turns.replayPendingInteractions();

  tellOpenChatWhatFinished();
}

/** Events of the open chat go to the window; a background chat only updates the activity summary. */
function hostEmit(host: DesktopHost, channel: string, payload: unknown): void {
  // Whichever chat starts a turn (open, beside, in a window, in the background): remember its project for the chat list.
  if (channel === 'agent:turn-start') {
    const config = host.session.config;
    // An incognito chat leaves no trace, not even which folder it worked in.
    if (config && !config.incognito) chatPlaces.record(config.sessionName || 'default', config.agentMode ?? 'build', config.projectRoot);
    // A turn the user started: turns for finished background work may follow it again.
    if (config && !(payload as { automatic?: boolean } | undefined)?.automatic) backgroundWake.userWrote(config.sessionName || 'default');
  }
  // The user pressed Stop: nothing starts by itself until they write again.
  if (channel === 'agent:interrupted') {
    const name = host.sessionName();
    // Stop also ends what the agent asked to be woken for; a new message does not (the agent still has the context to judge a late wake-up).
    if (name) { backgroundWake.hold(name); cancelWakeUpsFor(name); }
  }
  // A nested chat's first turn ended, wherever the chat is shown: tell the chat that started it.
  if (channel === 'agent:turn-end') {
    const name = host.sessionName();
    if (name) void nestedSessions.turnEnded(name);
    if (name) chatTurnEnded.emit(name);
    // Background work that ended during the turn is told now (queued before a background host is released below).
    if (name) setImmediate(() => { backgroundWake.check(name); backgroundWake.retryWaiting(); });
  }
  // The chat shown beside the open one streams to its own pane, tagged with its name.
  const windowed = hosts.isDetached(host) ? host.sessionName() : undefined;
  if (windowed) {
    chatWindows.send(windowed, channel, payload);
    if (channel === 'agent:processing' || channel === 'agent:turn-start' || channel === 'agent:turn-end') publishSessionActivity();
    return;
  }
  if (hosts.isBeside(host)) {
    sendToWindow('beside:event', { sessionName: host.sessionName(), channel, payload });
    if (channel === 'agent:processing' || channel === 'agent:turn-start' || channel === 'agent:turn-end') publishSessionActivity();
    return;
  }
  if (hosts.isActive(host)) {
    emit(channel, payload);
    if (channel === 'agent:processing' || channel === 'agent:turn-start') publishSessionActivity();
    if (channel === 'agent:turn-complete') postTurn.onTurnComplete(host);
    return;
  }
  // A chat working in the background took a message the user added to its turn. The main window's
  // queue holds that message until it hears this (the user switched away meanwhile); a dropped
  // report would have the queue send the message a second time. A chat beside the open one or in
  // a window got the same event through its own channel above.
  if (channel === 'agent:steered') emit(channel, payload);
  if (channel === 'agent:approval-needed' || channel === 'agent:qa-needed') notifyBackgroundWaiting(host);
  // Its turn ended: release the host once the turn has finished unwinding.
  if (!host.processing()) setImmediate(() => hosts.settle(host));
  publishSessionActivity();
}

/** Starts a turn for a chat whose background specialists or commands ended (see `agentHost/backgroundWake.ts`). */
const backgroundWake = createBackgroundWake<DesktopHost>({
  findHost: owner => hosts.find(owner),
  canStart: host => hosts.canStart(host),
  send: (host, text) => host.turns.sendUserMessage(text),
  settle: host => { if (!hosts.isActive(host)) hosts.settle(host); },
  pending: pendingFinishedWork,
  take: takeFinishedWork,
  restore: restoreFinishedWork,
  message: wakeMessage,
});
subscribeFinishedWork(owner => {
  backgroundWake.check(owner);
  // What the open chat waits for is part of its state (the wake-up banner).
  if (hosts.active.sessionName() === owner) pushState();
});

/** The project folder of the chat that is open. `sessionName` is the chat the dialog is shown for. */
function openChatProjectRoot(sessionName: unknown): string | undefined {
  assertOpenChat(sessionName, hosts.active.sessionName());
  return hosts.active.session.config?.projectRoot;
}

/** The approval rules saved for the open chat's project ("Always allow" answers and the like). */
export function openChatSavedRules(sessionName: unknown): SavedRule[] {
  const root = openChatProjectRoot(sessionName);
  return root ? listSavedRules(loadPermissionRules(root)) : [];
}

/** Remove one saved rule; the agent asks again from then on. False when the rule is not there any more. */
export function removeOpenChatSavedRule(sessionName: unknown, id: string): boolean {
  const root = openChatProjectRoot(sessionName);
  const next = root ? removeSavedRule(loadPermissionRules(root), id) : null;
  if (!root || !next) return false;
  savePermissionRules(root, next);
  return true;
}

/** What removing a specialist's branch answers: gone, or what would be lost (shown to the user, then passed back). */
export type SpecialistBranchRemoval = { status: 'removed' | 'missing' } | { status: 'needs-confirmation'; work: WorktreeWork; lines: string[] };

/** The worktrees specialists left in the open chat's repository, each with the work it holds. */
export function openChatSpecialistBranches(sessionName: unknown): SpecialistBranch[] {
  const root = openChatProjectRoot(sessionName);
  return root ? listSpecialistBranches(root) : [];
}

/** Remove one of them. With work in it nothing is removed until exactly that work was confirmed. */
export function removeOpenChatSpecialistBranch(sessionName: unknown, id: string, confirmedLoss?: WorktreeWork): SpecialistBranchRemoval {
  const root = openChatProjectRoot(sessionName);
  if (!root) return { status: 'missing' };
  const result = removeSpecialistBranch(root, id, confirmedLoss);
  return result.status === 'needs-confirmation' ? { ...result, lines: describeWorktreeLoss(result.work) } : result;
}

/** The memory of the chat that is open: the user's notes, and its project's when it works in one. `sessionName` is the chat the dialog is shown for. */
function openChatMemoryFor(sessionName: unknown): ChatMemory {
  assertOpenChat(sessionName, hosts.active.sessionName());
  const config = hosts.active.session.config;
  return chatMemoryOf({ agentMode: config?.agentMode, role: config?.role, config: { projectRoot: config?.projectRoot } });
}

/** The notes the agent keeps for the open chat (the "Agent memory" dialog). */
export function openChatMemory(sessionName: unknown): ScopedMemoryNote[] {
  return openChatMemoryFor(sessionName).list();
}

/** Delete one of those notes. False when there is none of that name in that scope. */
export function deleteOpenChatMemory(sessionName: unknown, scope: MemoryScope, name: string): boolean {
  return openChatMemoryFor(sessionName).remove(name, scope) !== null;
}

/**
 * The user corrected a note in the dialog. The store checks it exactly as it checks the agent's
 * own writing (name, limits, nothing that looks like a secret).
 */
export function saveOpenChatMemory(sessionName: unknown, scope: MemoryScope, input: { name: string; description: string; type: string; content: string }): { ok: true } | { ok: false; reason: string } {
  const saved = openChatMemoryFor(sessionName).save(input, scope);
  return saved.ok ? { ok: true } : { ok: false, reason: saved.reason };
}

/** Cancel the wake-up the open chat's agent set (the banner's Cancel). */
export function cancelOpenChatWakeUp(sessionName: unknown): boolean {
  const name = hosts.active.sessionName();
  assertOpenChat(sessionName, name);
  return !!name && cancelWakeUp(name);
}

/** Stop one background specialist of the open chat (the Specialists pane's Stop). `sessionName` is the chat the pane was showing. */
export function stopOpenChatSubagent(sessionName: unknown, id: string): boolean {
  const name = hosts.active.sessionName();
  // A pane left over from another chat must never stop something in the chat that is open now.
  assertOpenChat(sessionName, name);
  return !!name && stopBackgroundWork(name, id);
}

/** Ghost-text suggestions and the automatic design check after a turn (see `agentHost/postTurnHooks.ts`). */
const postTurn = createPostTurnHooks<DesktopHost>({
  preferences: () => desktopSettings.store.read().preferences,
  callActive: () => voicePresenceBus.snapshot().callActive,
  viewingScheduleRun: () => !!schedules.viewingScheduleRun,
  isOpen: host => hosts.isActive(host),
  emit,
  ask: (agent, model, prompt) => askWithModel(agent as never, model, prompt),
});

const automaticChatTitles = createAutomaticChatTitles(() => desktopSettings.store.read().preferences);

function notifyBackgroundWaiting(host: DesktopHost): void {
  if (!Notification.isSupported()) return;
  new Notification({ title: 'A chat is waiting for you', body: 'A chat working in the background needs your answer before it can continue.' }).show();
  void host;
}

/** Which chats work in a worktree of their own (shared by the worktree rules and the chat list). */
const worktreeIndex = new WorktreeIndex(join(getFlexCrewHome(), 'worktrees.json'));
/** Per-chat Git worktrees for Code chats (rules in `worktrees/worktreeHost.ts`). */
const worktrees = createWorktreeHost({
  index: worktreeIndex,
  current: () => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    if (!config || !agent) return null;
    return {
      sessionName: config.sessionName || 'default',
      mode: config.agentMode ?? 'build',
      // A chat on a machine works in a folder there; its worktree is made there too.
      codeFolder: config.remote ? config.remote.folder : getCodeWorkspaceFolder() ?? null,
      projectRoot: config.projectRoot,
      processing: turns.processing,
      started: agent.context.state.messages.length > 0,
      remote: !!config.remote,
      incognito: config.incognito === true,
    };
  },
  accessOf: sessionName => accessFor(remoteChats.get(sessionName)?.connection),
  isRemote: sessionName => !!remoteChats.get(sessionName),
  // The chat goes back to the repository folder on the machine once its worktree is gone.
  onRemoved: (sessionName, worktree) => {
    const chat = remoteChats.get(sessionName);
    if (chat) remoteChats.set(sessionName, { connection: chat.connection, folder: worktree.repoRoot });
  },
  branchPrefix: () => desktopSettings.store.read().preferences.worktreeBranchPrefix,
  reopen: (sessionName, folder) => {
    const remote = remoteChats.get(sessionName);
    // A chat on a machine continues in the worktree folder there; the chat is read from `remote-chats.json` when it boots.
    if (remote) remoteChats.set(sessionName, { connection: remote.connection, folder });
    return initAgent(remote ? agentSession.config?.projectRoot : folder, sessionName, 'build', {
    coworkProjectId: undefined,
    appendSystemPrompt: desktopSettings.agentConfig(folder).appendSystemPrompt,
    connectedDirs: [],
  });
  },
  isWorking: sessionName => hosts.running().includes(sessionName),
});

/** Turn the Worktree toggle on for the open Code chat. */
export async function enableWorktree(): Promise<DesktopAgentState> {
  await worktrees.enable();
  return readState();
}

/** Remove a chat's worktree; with work in it, only after the user confirmed exactly that loss. */
export function cleanupWorktree(sessionName: unknown, confirmedLoss?: unknown): WorktreeCleanupResult {
  assertChatName(sessionName);
  return worktrees.cleanup(sessionName, parseWorktreeWork(confirmedLoss));
}

/** Remove worktrees unused for 30 days that hold no work (run once after startup). */
export function sweepIdleWorktrees(): void {
  try {
    worktrees.sweepIdle();
  } catch (error) {
    console.error('Idle worktrees could not be checked:', error);
  }
}

/** The confirmed loss as sent back by the renderer: two lists of short strings, or nothing. */
function parseWorktreeWork(value: unknown): WorktreeWork | undefined {
  if (value === undefined || value === null) return undefined;
  const raw = value as Partial<WorktreeWork>;
  const list = (items: unknown): items is string[] => Array.isArray(items) && items.length <= 100_000 && items.every(item => typeof item === 'string' && item.length <= 4096);
  if (typeof raw !== 'object' || !list(raw.uncommitted) || !list(raw.unpushed)) throw new Error('Invalid confirmation.');
  return { uncommitted: raw.uncommitted, unpushed: raw.unpushed };
}

/** The disk and Git of the chat's folder: this computer, or the machine it works on over ssh. */
/** How to reach files and Git: on the machine of a chat that works on one, else on this computer. */
function accessFor(connection: RemoteConnection | null | undefined): RepoAccess {
  return connection ? remoteRepoAccess(spawnSyncRemote(connection, () => sshOptionsFor(connection))) : localRepoAccess;
}

function repoAccessFor(config: { remote?: { connection: RemoteConnection } } | null | undefined): RepoAccess {
  return accessFor(config?.remote?.connection);
}

/** What the open chat changed, for the Changes pane (Code and Cowork chats). */
export function getSessionChanges(): SessionChanges {
  const agent = agentSession.boot?.agent;
  const config = agentSession.config;
  if (!agent || !config) throw new Error('Open a chat first.');
  if (config.agentMode !== 'build' && config.agentMode !== 'cowork') throw new Error('Changes are shown for Code and Cowork chats.');
  return sessionChanges({
    access: repoAccessFor(config),
    folder: agent.workspace.root,
    baseCommit: worktrees.baseCommit(config.sessionName || 'default'),
    snapshots: () => agent.editSnapshots.all(),
  });
}

/** Reject one file's change: put it back as it was. Refused while the chat is working on files. */
export function revertSessionFile(input: unknown): RevertResult {
  const agent = agentSession.boot?.agent;
  if (!agent) throw new Error('Open a chat first.');
  if (turns.processing) throw new Error('Wait for the current task to finish before reverting a file.');
  const change = (input && typeof input === 'object' ? input : {}) as Partial<FileChange>;
  if (typeof change.path !== 'string' || typeof change.revision !== 'string' || (change.before !== null && typeof change.before !== 'string')) {
    throw new Error('Invalid file change.');
  }
  if (agent.workspace.isIgnored(change.path)) throw new Error('This file cannot be changed from here.');
  return revertFileChange(agent.workspace.root, { path: change.path, before: change.before, revision: change.revision, omitted: change.omitted }, repoAccessFor(agentSession.config));
}

/** How Git hosts are reached: the user's CLIs, and the server kinds they told us for self-hosted names. */
const gitHostDeps: PullRequestDeps = {
  run: nodeCliRunner,
  adapter: (kind, remote) => gitHostAdapter(kind, remote, undefined, (kind, host) => (kind === 'bitbucket-cloud' || kind === 'bitbucket-server' ? gitHostTokens.get(kind, host) : undefined)),
  knownHosts: () => desktopSettings.store.read().preferences.gitHostKinds,
};

/** Git and the host CLIs run on the machine a remote chat works on. */
function remoteGitDeps(connection: RemoteConnection): PullRequestDeps {
  const run = createRemoteCliRunner(connection, () => sshOptionsFor(connection));
  return { ...gitHostDeps, run, adapter: (kind, remote) => gitHostAdapter(kind, remote, run, (kind, host) => (kind === 'bitbucket-cloud' || kind === 'bitbucket-server' ? gitHostTokens.get(kind, host) : undefined)) };
}

/** Remember what kind of server a self-hosted name is; only the saved answers change. */
function rememberGitHostKind(host: string, kind: Exclude<GitHostKind, 'unknown'>): void {
  const settings = desktopSettings.store.read();
  const gitHostKinds = { ...settings.preferences.gitHostKinds, [host]: kind };
  desktopSettings.store.save({ ...settings, preferences: { ...settings.preferences, gitHostKinds } }, settings.revision);
}

/** Pull requests of the open Code chat: create, checks, merge when ready, opt-in auto-fix. */
export const pullRequests = createPullRequestHost({
  git: gitHostDeps,
  current: () => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    if (!config || !agent || (config.agentMode ?? 'build') !== 'build' || schedules.viewingScheduleRun) return null;
    // A chat on another machine pushes and opens its pull request from there, with that machine's sign-ins.
    const git = config.remote ? remoteGitDeps(config.remote.connection) : undefined;
    return { sessionName: config.sessionName || 'default', folder: agent.workspace.root, processing: turns.processing, ...(git ? { git } : {}) };
  },
  openExternal: url => { void openExternalSafe(url).catch(() => false); },
  rememberHostKind: rememberGitHostKind,
  archiveOnMerge: () => desktopSettings.store.read().preferences.archiveMergedChats,
  archive: async name => { await agentSession.setSessionArchived(name, true); },
  // The renderer puts the message into the chat's normal queue, like a typed message.
  sendToChat: (sessionName, text) => emit('pr:event', { kind: 'fix', sessionName, text }),
  notify: (sessionName, text) => emit('pr:event', { kind: 'stopped', sessionName, text }),
  ask: prompt => {
    const agent = agentSession.boot?.agent;
    if (!agent) throw new Error('The chat is not ready.');
    return agent.askSideQuestion(prompt);
  },
  onStatus: (sessionName, status) => chatPullRequests.rememberBranchStatus(sessionName, status),
  onCreated: (sessionName, pullRequest) => chatPullRequests.rememberCreated(sessionName, pullRequest),
});
startPullRequestMonitor(pullRequests);

const chatRepositoryOf = createChatRepositoryResolver({
  remote: sessionName => {
    const remote = remoteChats.get(sessionName);
    return remote ? { folder: remote.folder, git: remoteGitDeps(remote.connection) } : null;
  },
  openCodeFolder: sessionName => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    return config && agent && (config.sessionName || 'default') === sessionName && (config.agentMode ?? 'build') === 'build' ? agent.workspace.root : null;
  },
  worktreePath: sessionName => worktreeIndex.get(sessionName)?.path ?? null,
  lastFolder: sessionName => chatPlaces.folderToRestore(sessionName) ?? null,
  local: gitHostDeps,
});

/**
 * Every pull request each chat opened or works on, several per chat (`docs/code-workspace.md`,
 * "Pull requests of a chat"): the chat list count, the bar's picker and the agent's
 * `pull_request_feedback`. Only reads; push, create and merge stay the user's clicks.
 */
export const chatPullRequests = createChatPullRequestsHost({
  store: new ChatPullRequestStore(join(getFlexCrewHome(), 'chat-pull-requests.json')),
  repositoryOf: chatRepositoryOf,
  openChat: () => {
    const config = agentSession.config;
    return config && (config.agentMode ?? 'build') === 'build' ? config.sessionName || 'default' : null;
  },
  changed: sessionName => emit('chat-list:pull-requests', { sessionName, pullRequests: chatPullRequests.list(sessionName) }),
  openExternal: url => { void openExternalSafe(url).catch(() => false); },
});
setChatPullRequestsPort({
  list: sessionName => chatPullRequests.list(sessionName),
  feedback: (sessionName, url) => chatPullRequests.feedback(sessionName, url),
});
startPullRequestMonitor(chatPullRequests);

/** Chats that have their own model (race candidates); every other chat uses the default from Settings. */
const remoteChats = createRemoteChats(join(getFlexCrewHome(), 'remote-chats.json'), getFlexCrewHome());
/**
 * The saved machines the server tools work on (`docs/server-agent.md`): found by name, saved after
 * the user approves it in the chat, each in the signed-in user's home there.
 */
const serverMachines = createServerMachines({
  connections: () => remoteHost.list(),
  home: connection => homeFolderOf(serverShellForConnection(connection)),
  save: input => remoteHost.save(input),
  test: id => remoteHost.test(id),
  takeChatPassword: chat => removedSecrets.take(chat),
  savePassword: async (id, password) => { await remoteHost.setPassword(id, password); },
});
setServerMachines(serverMachines);
/** Which project each chat belongs to, for the chat list (rules in `sessions/chatPlacesHost.ts`, adapters in `sessions/chatPlacesRuntime.ts`). */
const chatPlaces = createChatPlaces({
  worktrees: () => worktreeIndex.entries(),
  remotes: () => Object.fromEntries(Object.entries(remoteChats.all()).map(([name, chat]) => [name, { machine: chat.connection.name, folder: chat.folder }])),
});
/** What the chat list reads. */
export const listChatPlaces = (): ChatPlaces => chatPlaces.list();
/** Once per computer: chats from before the record get the project they worked in. */
export const backfillChatPlaces = async (): Promise<void> => chatPlaces.backfillOnce((await agentSession.listSessions()).map(session => session.name));
/** Only chats that exist may be grouped or nested: the names come from the window. */
async function assertChatsExist(names: readonly string[]): Promise<void> {
  const known = new Set((await agentSession.listSessions()).map(session => session.name));
  if (names.some(name => !known.has(name))) throw new Error('That chat no longer exists.');
}
/** The user put a chat in a group within its project (null: no group). */
export async function setChatGroup(name: string, group: string | null): Promise<ChatPlaces> {
  await assertChatsExist([name]);
  chatPlaces.setGroup(name, group);
  return chatPlaces.list();
}
/** The user nested a chat under another of the same kind, or (null) listed it on its own again. */
export async function nestChat(child: string, parent: string | null): Promise<ChatPlaces> {
  await assertChatsExist(parent ? [child, parent] : [child]);
  chatPlaces.nestUnder(child, parent);
  return chatPlaces.list();
}
const chatModels = new ChatModelStore(join(getFlexCrewHome(), 'chat-models.json'));

/** Model race: the same task in one Code chat per model, each in its own worktree. */
export const races = createRaceHost({
  settings: () => desktopSettings.store.read(),
  models: chatModels,
  races: new RaceStore(join(getFlexCrewHome(), 'races.json')),
  current: () => {
    const config = agentSession.config;
    if (!config || schedules.viewingScheduleRun) return null;
    // A chat on another machine races there: every candidate is a chat on the same machine and folder.
    if (config.remote) return { folder: config.remote.folder, mode: config.agentMode ?? 'build', processing: turns.processing, remote: true };
    return { folder: getCodeWorkspaceFolder() ?? null, mode: config.agentMode ?? 'build', processing: turns.processing };
  },
  canUseWorktree: folder => canUseWorktree(folder, repoAccessFor(agentSession.config)),
  running: () => hosts.running(),
  waiting: () => getSessionActivity().waiting.map(item => item.sessionName),
  maxRunning: () => desktopSettings.store.read().preferences.maxRunningSessions,
  newChatName: () => uniqueCodeChatName(),
  createChat: async name => {
    // Written down before the chat is created so it boots on the machine (the model race's own order, like the model itself).
    const remote = agentSession.config?.remote;
    if (remote) remoteChats.set(name, { connection: remote.connection, folder: remote.folder });
    try {
      await agentSession.createSession('build', name, { keepWorkspace: true });
    } catch (error) {
      if (remote) remoteChats.delete(name);
      throw error;
    }
  },
  enableWorktree: async () => { await worktrees.enable(); },
  // A turn resolves when it ends; a race only needs to know it is running before the next chat opens.
  startTurn: text => startedTurn(() => sendUserMessage(text)),
  chatExists: async name => (await agentSession.listSessions()).some(chat => chat.name === name),
  archive: async name => { await agentSession.setSessionArchived(name, true); },
  changes: (folder, name) => {
    const access = candidateAccess(name);
    const worktree = findSessionWorktree(folder, name, access);
    const changes = worktree ? gitChanges(worktree.path, worktree.baseCommit, access) : null;
    if (!changes) return null;
    return {
      files: changes.files.length + changes.moreFiles,
      additions: changes.files.reduce((sum, file) => sum + file.additions, 0),
      deletions: changes.files.reduce((sum, file) => sum + file.deletions, 0),
    };
  },
  usage: name => sessionRuntimes().get(name)?.usage ?? { tokens: 0, usd: 0 },
  tests: async name => lastTestCounts(await agentSession.loadSessionMessages(name)),
  startTests: async (folder, name) => {
    const chat = remoteChats.get(name);
    const worktree = findSessionWorktree(folder, name, candidateAccess(name));
    if (!worktree) return 'it has no worktree to test.';
    try {
      if (!chat) {
        getTestRunManager().start(name, worktree.path);
        return null;
      }
      // On the machine: read its commands there, run the first one there.
      const manager = getRemoteTestRunManager(chat.connection, () => sshOptionsFor(chat.connection));
      const { commands, problem } = await readRemoteTestCommands(nodeRemoteExec(chat.connection, { ssh: () => sshOptionsFor(chat.connection), timeoutMs: 20_000 }), worktree.path);
      const first = commands[0];
      if (problem || !first) return problem ?? 'no test command found.';
      manager.startCommand(name, worktree.path, { name: first.name, command: first.command, script: first.script });
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  },
  testRun: name => {
    const chat = remoteChats.get(name);
    const state = (chat ? getRemoteTestRunManager(chat.connection, () => sshOptionsFor(chat.connection)) : getTestRunManager()).snapshot(name);
    if (state.status === 'idle') return null;
    return { running: state.status === 'running', counts: state.report ? { passed: state.report.passed, failed: state.report.failed } : null };
  },
});

/**
 * Start a turn and resolve once it is running (true), or as soon as the send says it did not start (false).
 * A turn resolves when it ends, which is too late for callers that only need to open the next chat.
 */
function startedTurn(send: () => Promise<unknown>): Promise<boolean> {
  return new Promise<boolean>(resolve => {
    let settled = false;
    const done = (started: boolean) => { if (settled) return; settled = true; clearInterval(timer); resolve(started); };
    const timer = setInterval(() => { if (turns.processing) done(true); }, 50);
    void send().then(started => done(started === true), () => done(false));
  });
}

/** How to reach a race candidate's files: on its machine when it has one, else here. */
function candidateAccess(sessionName: string): RepoAccess {
  return accessFor(remoteChats.get(sessionName)?.connection);
}

/** A chat name no race candidate or fork has taken (names carry a millisecond timestamp). */
function uniqueCodeChatName(): string {
  return uniqueChatName('build');
}

function uniqueChatName(mode: AgentMode): string {
  let name = freshSessionName(mode);
  while (chatModels.get(name) || takenChatNames.has(name)) name = `${name}-${Math.random().toString(36).slice(2, 6)}`;
  takenChatNames.add(name);
  return name;
}
const takenChatNames = new Set<string>();

/** The chat open in the main window, for features that start another chat from it; null when none is ready or a scheduled run is shown. */
function openChatFacts(): { name: string; mode: string; remote: boolean } | null {
  const config = agentSession.config;
  if (!config || schedules.viewingScheduleRun) return null;
  return { name: config.sessionName || 'default', mode: config.agentMode ?? 'build', remote: !!config.remote };
}

/** Whether one more chat may start working: a new chat needs a free slot of its own, and the open chat's slot (if it works) is not free. */
function atRunningCap(): boolean {
  return hosts.running().length >= desktopSettings.store.read().preferences.maxRunningSessions;
}

/** "In a new chat" for a task spoken in a voice call: starts in the background and the call stays where it is. */
export const voiceTasks = createVoiceTaskHost({
  current: openChatFacts,
  atCap: atRunningCap,
  newChatName: mode => uniqueChatName(mode as AgentMode),
  createChat: async (mode, name) => { await agentSession.createSession(mode as AgentMode, name, { keepWorkspace: true }); },
  // A turn resolves when it ends; the voice task only needs to know it is running.
  startTurn: text => startedTurn(() => sendMessage(text)),
  openChat: async name => { await agentSession.switchSession(name); },
  working: () => turns.processing,
  markFinished: name => hosts.markFinished(name),
});

/** Timeline of the open Code chat: turns, what each changed, and "fork from here". */
export const timeline = createTimelineHost({
  current: () => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    if (!config || !agent || (config.agentMode ?? 'build') !== 'build' || schedules.viewingScheduleRun) return null;
    const snapshots = agent.editSnapshots.all();
    const remote = config.remote;
    const access = remote ? repoAccessFor(config) : undefined;
    return {
      ...(remote && access ? { remote: { access, register: (name: string, folder: string) => { remoteChats.set(name, { connection: remote.connection, folder }); } } } : {}),
      sessionName: config.sessionName || 'default',
      folder: agent.workspace.root,
      processing: turns.processing,
      incognito: config.incognito === true,
      messages: agent.context.state.messages,
      snapshots,
      snapshotsDropped: snapshots.length >= MAX_SNAPSHOTS,
      readFile: file => {
        try {
          if (access) {
            // On the machine: a plain relative path inside the folder, a regular file of reasonable size.
            if (!file || file.startsWith('/') || file.split('/').includes('..')) return null;
            const full = access.path.join(agent.workspace.root, file);
            return access.kindOf(full) === 'file' && access.sizeOf(full) < 2_000_000 ? access.readFile(full).toString('utf8') : null;
          }
          if (agent.workspace.isIgnored(file)) return null;
          // `resolve` refuses paths outside the chat's folders.
          const full = agent.workspace.resolve(file);
          return lstatSync(full, { throwIfNoEntry: false })?.isFile() ? readFileSync(full, 'utf8') : null;
        } catch {
          return null;
        }
      },
    };
  },
  canUseWorktree,
  branchPrefix: () => desktopSettings.store.read().preferences.worktreeBranchPrefix,
  newChatName: uniqueCodeChatName,
  saveHistory: async (name, messages) => { await getStorageProvider(sessionStoreRoot()).sessions.save(name, [...messages]); },
  adoptWorktree: (name, worktree) => worktrees.adopt(name, worktree),
  onForked: (parent, child) => chatPlaces.recordFork(parent, child),
  openChat: async name => { await agentSession.switchSession(name); },
});

/** "Start from an issue" for the open Code chat. */
export const issues = createIssueHost({
  git: gitHostDeps,
  current: () => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    if (!config || !agent || (config.agentMode ?? 'build') !== 'build' || schedules.viewingScheduleRun) return null;
    // A chat on another machine reads the issues from there, with that machine's sign-ins.
    if (config.remote) return { folder: agent.workspace.root, started: agent.context.state.messages.length > 0, processing: turns.processing, git: remoteGitDeps(config.remote.connection) };
    const folder = getCodeWorkspaceFolder();
    if (!folder) return null;
    return { folder, started: agent.context.state.messages.length > 0, processing: turns.processing };
  },
  enableWorktree: async branchSlug => (await worktrees.enable({ branchSlug })).branch,
});

/** Notes chats leave for each other, and what an agent may see of other chats. */
const sessionNotes = createSessionNotesHost({
  inbox: new SessionInbox(join(getFlexCrewHome(), 'session-notes.json')),
  listSessions: () => agentSession.listSessions(),
  loadMessages: name => agentSession.loadSessionMessages(name),
  running: () => hosts.running(),
  onDelivered: target => { if (target === hosts.active.sessionName()) pushState(); },
  parents: () => Object.fromEntries(Object.entries(chatPlaces.list()).map(([name, place]) => [name, place.parent])),
});
setSessionDirectory(sessionNotes.directory);

/** "Fork" on a reply: the open chat's conversation up to that reply, in a new chat of the same kind. */
export const chatForks = createChatForker({
  open: () => {
    const config = agentSession.config;
    const agent = agentSession.boot?.agent;
    if (!config || !agent) return null;
    return { sessionName: config.sessionName || 'default', mode: config.agentMode ?? 'build', processing: turns.processing, remote: !!config.remote, incognito: config.incognito === true, messages: agent.context.state.messages };
  },
  newChatName: mode => uniqueChatName(mode as AgentMode),
  createChat: async (mode, name) => { await agentSession.createSession(mode as AgentMode, name, { keepWorkspace: true }); },
  seedOpenChat: async messages => {
    const target = agentSession.boot?.agent;
    if (!target) throw new Error('The new chat is not ready.');
    target.context.state.messages = messages;
    target.saveHistory();
    pushState();
  },
  recordFork: (parent, child) => chatPlaces.recordFork(parent, child),
  setTitle: async (name, title) => { await agentSession.renameSession(name, title); },
  titleOf: async name => (await agentSession.listSessions()).find(session => session.name === name)?.title,
});

/** `start_session`: a task an agent starts in a chat of its own, listed under the chat that started it. */
const nestedSessions = createNestedSessionHost({
  open: openChatFacts,
  isNested: name => chatPlaces.isNested(name),
  atCap: atRunningCap,
  newChatName: mode => uniqueChatName(mode as AgentMode),
  createChat: async (mode, name) => { await agentSession.createSession(mode as AgentMode, name, { keepWorkspace: true }); },
  canUseWorktree: () => {
    const folder = getCodeWorkspaceFolder();
    return !!folder && canUseWorktree(folder, repoAccessFor(agentSession.config));
  },
  enableWorktree: async () => { await worktrees.enable(); },
  copyConversation: async from => {
    // The starting chat is working, so it has a live agent; its conversation does not hold the running turn's own steps yet.
    const source = hosts.find(from)?.session.boot?.agent.context.state.messages ?? await agentSession.loadSessionMessages(from);
    const target = agentSession.boot?.agent;
    if (!target) throw new Error('The new chat is not ready.');
    target.context.state.messages = inheritedConversation(source);
    target.saveHistory();
    pushState();
  },
  // A turn resolves when it ends; starting a nested chat only needs to know it is running.
  startTurn: text => startedTurn(() => sendMessage(text)),
  openChat: async name => { await agentSession.switchSession(name); },
  working: () => turns.processing,
  markFinished: name => hosts.markFinished(name),
  recordNested: (parent, child) => chatPlaces.recordNested(parent, child),
  forgetChat: name => { chatPlaces.forget(name); takenChatNames.delete(name); },
  setTitle: async (name, title) => { await agentSession.renameSession(name, title); },
  // Read from the live agent while it is still there (the save of the last message may not have landed yet).
  lastReply: async name => {
    const live = hosts.active.sessionName() === name ? hosts.active : hosts.find(name);
    const messages = live?.session.boot?.agent.context.state.messages ?? await agentSession.loadSessionMessages(name);
    return recentTranscript(messages, 20).filter(message => message.role === 'assistant').at(-1)?.text ?? null;
  },
  leaveNote: (parent, note) => { sessionNotes.deliverFromNested(parent, note); },
});
setNestedSessionStarter(nestedSessions.starter);
/** "Start in a new chat" on a suggested task of the open chat: one click starts it as a nested chat. */
export const startNestedSessionFromCard = (input: unknown) => nestedSessions.startFromCard(input);

/** Chats shown beside the open one or in a window of their own (see `agentHost/secondaryChats.ts`). */
const secondary = createSecondaryChats({
  hosts,
  agentSession: { listSessions: () => agentSession.listSessions() },
  directory: sessionNotes.directory,
  chatWindows,
  sendToWindow,
  sendToPrimaryWindow,
  focusPrimaryWindow,
  sessionStoreRoot,
  maxRunningSessions: () => desktopSettings.store.read().preferences.maxRunningSessions,
});
export const { listChatViews, readChatView, openBesideChat, openChatWindow, getChatWindowState, stageChatWindowFiles, sendChatWindowMessage, steerChatWindow, withdrawChatWindowSteer, steerBesideChat, withdrawBesideSteer, interruptChatWindow, resolveChatWindowApproval, openChatWindowInApp, closeBesideChat, getBesideState, sendBesideMessage, interruptBesideChat, resolveBesideApproval } = secondary;
const { pushWindowState, pushBesideState, besideTaken } = secondary;

/** Remove a note from the open chat's inbox (read, or passed on to the assistant). */
export function dismissSessionNote(noteId: unknown): DesktopAgentState | null {
  sessionNotes.dismiss(agentSession.config?.sessionName, noteId);
  // The window draws the banner from the chat's state: without this it would keep showing the note.
  pushState();
  return readState();
}

/** Let the open chat refuse (or accept again) messages from other chats. */
export function setSessionNotesBlocked(blocked: unknown): DesktopAgentState | null {
  sessionNotes.setBlocked(agentSession.config?.sessionName, blocked);
  pushState();
  return readState();
}

/** Which chats are working, waiting or finished, for the sidebar and the approvals inbox. */
export function getSessionActivity(): SessionActivity {
  const paused = new Map(sessionRuntimes().paused().map(entry => [entry.sessionName, describeBudgetBreach(entry.breach)]));
  const usage: Record<string, { tokens: number; usd: number }> = {};
  for (const name of [...hosts.running(), ...hosts.finished()]) {
    const used = sessionRuntimes().get(name)?.usage;
    if (used) usage[name] = used;
  }
  return buildSessionActivity({
    open: hosts.active.sessionName(),
    running: hosts.running(),
    finished: hosts.finished(),
    usage,
    background: [...hosts.parked(), ...hosts.secondary()].map(host => ({
      sessionName: host.sessionName()!,
      interactions: host.turns.pendingInteractions(),
      budgetPause: paused.get(host.sessionName()!),
    })),
  });
}

/** Release every chat host and window (app quit): connectors, timers and background tasks end with the app. */
let hostsShutDown = false;
export function shutdownHosts(): void {
  if (hostsShutDown) return;
  hostsShutDown = true;
  stopAllBackgroundWork();
  for (const host of hosts.all()) void host.session.disposeBoot().catch(() => undefined);
  // Incognito chats end with the app: only their staged files are on disk.
  for (const name of incognitoChats) { try { removeStagedAttachments(sessionStoreRoot(), name); } catch { /* best effort */ } }
  for (const name of hosts.secondary().flatMap(host => host.sessionName() ?? [])) chatWindows.close(name);
  clearInterval(triggerTimer);
}

const waitingApprovals = () => waitingApprovalsOf(hosts);

const activity = createActivityPublisher({
  emitActivity: value => emit('agent:session-activity', value),
  getActivity: () => getSessionActivity(),
  waitingApprovals: () => waitingApprovals(),
  openChatName: () => hosts.active.sessionName(),
  listSessions: () => agentSession.listSessions(),
  loadMessages: name => agentSession.loadSessionMessages(name),
  crew: voicePresenceBus,
});
const publishSessionActivity = (): void => activity.publish();

/** Stop a chat's turn by name (the open chat or one working in the background). */
export function interruptSession(sessionName: unknown): SessionActivity {
  if (typeof sessionName !== 'string') throw new Error('Invalid chat name.');
  hosts.find(sessionName)?.turns.interruptAgent();
  return getSessionActivity();
}

// Forwarders: each call goes to the chat that is open at that moment.
const initAgent: SessionModule['initAgent'] = async (...args) => {
  const state = await agentSession.initAgent(...args);
  tellOpenChatWhatFinished();
  return state;
};

/**
 * A chat was opened: if work it left in the background ended while it had no live agent (the app
 * was closed, or the chat was), it is told now. A chat with nothing waiting is left alone.
 */
function tellOpenChatWhatFinished(): void {
  const name = hosts.active.sessionName();
  if (name) setImmediate(() => backgroundWake.check(name));
}
const setAgentMode: SessionModule['setAgentMode'] = (...args) => agentSession.setAgentMode(...args);
/** Turns produced outside agent runs (voice captions); deferred while a turn runs, then published. */
const externalTurns = new ExternalTurnWriter({
  onWritten: (_target, messages) => {
    // Live append for the open chat, then `agent:state` with the persisted history.
    for (const message of messages) {
      emit('agent:append-message', {
        id: message.id ?? `${Date.now()}`,
        role: message.getType() === 'human' ? 'user' : 'assistant',
        content: typeof message.content === 'string' ? message.content : '',
        kind: 'text',
        timestamp: String(message.additional_kwargs?.timestamp ?? new Date().toISOString()),
      } satisfies ChatMessage);
    }
    pushState();
  },
});
/** Whether any host (open, parked, beside or in a window) holds this chat in memory, so a write to its stored copy would be lost. */
export function isChatLoaded(sessionName: string): boolean {
  return hosts.all().some(host => host.sessionName() === sessionName);
}

/**
 * Adds messages that arrived from the cloud to a chat a host holds in memory (open, parked, beside or in a window), so
 * the open chat shows them at once and a later save does not overwrite them. `busy` while that chat works (it is asked
 * again on the next round), `missing` when no host holds it. Never splits a tool call from its results.
 */
export function appendCloudMessages(sessionName: string, messages: ReadonlyArray<ReturnType<typeof deserializeMessages>[number]>): 'ok' | 'busy' | 'missing' {
  const host = hosts.all().find(h => h.sessionName() === sessionName);
  const agent = host?.session.boot?.agent;
  if (!host || !agent) return 'missing';
  if (hosts.isBusy(host) || host.turns.processing) return 'busy';
  const history = agent.context.state.messages;
  history.splice(findExternalInsertIndex(history), 0, ...messages);
  agent.saveHistory();
  if (hosts.active.sessionName() === sessionName) {
    for (const message of messages) {
      emit('agent:append-message', {
        id: message.id ?? `${Date.now()}`,
        role: message.getType() === 'human' ? 'user' : 'assistant',
        content: typeof message.content === 'string' ? message.content : '',
        kind: 'text',
        timestamp: String(message.additional_kwargs?.timestamp ?? new Date().toISOString()),
      } satisfies ChatMessage);
    }
    pushState();
  }
  return 'ok';
}

/** Whether the chat runs on an SSH/WSL machine (such chats never sync). */
export function isRemoteChat(sessionName: string): boolean {
  return !!remoteChats.get(sessionName);
}

/** Whether the open chat may not start a turn now because the cap on working chats is reached. */
export function isAtRunningCap(): boolean {
  return !hosts.canStart(hosts.active);
}

/** Refuses a new turn when the cap on working chats is reached; the message is kept by the queue. */
function mayStartTurn(): boolean {
  if (hosts.canStart(hosts.active)) return true;
  const cap = desktopSettings.store.read().preferences.maxRunningSessions;
  emit('agent:error', { message: `${cap} chats are already working. Wait for one to finish or stop it, then send again. You can raise this in Settings (Maximum running chats).` });
  return false;
}
const sendMessage: TurnModule['sendMessage'] = async (...args) => (mayStartTurn() ? turns.sendMessage(...args) : false);
const sendUserMessage: TurnModule['sendUserMessage'] = async (...args) => {
  if (!mayStartTurn()) return false;
  // A new Code chat with no folder takes the one folder the user's first message names.
  await adoptFolderFromMessage(args[0]);
  return turns.sendUserMessage(...args);
};
const editMessage: TurnModule['editMessage'] = async (...args) => (mayStartTurn() ? turns.editMessage(...args) : false);
const requestCoworkFolderPermission: TurnModule['requestCoworkFolderPermission'] = (...args) => turns.requestCoworkFolderPermission(...args);
export const sideChat = createSideChat(agentSession, turns);
const workspaces = createDesktopWorkspaces({
  agentSession, initAgent, requestCoworkFolderPermission, readState, pushState,
  assertWorkspaceIdle: () => {
    if (turns.sideTurnActive) throw new Error('Stop Side Chat before changing workspaces.');
    if (turns.localToolTurn) throw new Error('Wait for the current CLI turn to finish before changing its workspace.');
  },
});
export const {
  setCoworkWorkspaces, setCoworkWorkspace, addCoworkFolders, removeCoworkFolder, setCoworkPrimaryFolder,
  setCodeWorkspace, setDesignWorkspace, setDiagramWorkspace, applyWorkspaceFolder, addConnectedFolders, selectCoworkProject,
  createCoworkProject, updateCoworkProject, deleteCoworkProjectById, importCoworkFromChat, pickProjectRoot,
  listFolderFiles, readWorkspaceFile, resolveViewablePath, openEditableFile, saveEditableFile,
} = workspaces;
const adoptFolderFromMessage = createFolderFromMessage({
  readState,
  setCodeWorkspace: folder => workspaces.setCodeWorkspace(folder),
  notify: text => emit('agent:append-message', { id: `folder-${Date.now()}`, role: 'system', content: text, kind: 'text', timestamp: new Date().toISOString() } satisfies ChatMessage),
  probe: {
    home: homedir(),
    windows: process.platform === 'win32',
    folder: candidate => {
      try { return statSync(candidate).isDirectory() ? realpathSync.native(candidate) : null; } catch { return null; }
    },
  },
});
/** Triggered runs: schedules that work in their own worktree, open a draft pull request, or start from an event. */
const triggeredRuns = createTriggeredRuns({
  store: new AutomationStore(join(getFlexCrewHome(), 'schedule-automation.json')),
  git: gitHostDeps,
  enableWorktree: async () => (await worktrees.enable()).branch,
  spend: { setCap: setSessionCostCap, usd: sessionUsageUsd },
});

const schedules = createDesktopSchedules({
  session: agentSession, initAgent, setAgentMode, setCodeWorkspace, setCoworkWorkspace, sendMessage,
  pickWorkspace: title => pickDirectoryWithParent(getWindow(), title),
  readState, pushState, emit,
  interrupt: () => turns.interruptAgent(),
  automation: triggeredRuns, isProcessing: () => turns.processing || settingsReloading,
});

/** Look once at the event triggers (failed checks, labelled issues) and start the runs that are due. */
export async function pollScheduleTriggers(): Promise<number> {
  // An event run takes over the open chat like a timed run does, so it waits for a quiet moment.
  if (isHostBusy() || hosts.running().length > 0) return 0;
  return triggeredRuns.poll(schedules.getSchedules(), id => schedules.isScheduleRunning(id), (task, payload) => schedules.runTriggeredTask(task, payload));
}

/** The triggered-run options of a schedule, for the schedule form. */
export function getScheduleAutomation(taskId: unknown): ScheduleAutomation | null {
  return typeof taskId === 'string' ? triggeredRuns.get(taskId) : null;
}

const triggerTimer = setInterval(() => { void pollScheduleTriggers().catch(() => undefined); }, AUTOMATION_LIMITS.pollMs);
// Watching triggers must never keep the app alive.
triggerTimer.unref?.();


export const sessionStore: SessionModule['sessionStore'] = (...args) => agentSession.sessionStore(...args);
export const listSessions: SessionModule['listSessions'] = (...args) => agentSession.listSessions(...args);
export const renameSession: SessionModule['renameSession'] = (...args) => agentSession.renameSession(...args);
export const setSessionPinned: SessionModule['setSessionPinned'] = (...args) => agentSession.setSessionPinned(...args);
export const setSessionArchived: SessionModule['setSessionArchived'] = (...args) => agentSession.setSessionArchived(...args);
export const searchSessions: SessionModule['searchSessions'] = (...args) => agentSession.searchSessions(...args);
export const switchSession: SessionModule['switchSession'] = async (...args) => {
  const state = await agentSession.switchSession(...args);
  tellOpenChatWhatFinished();
  return state;
};
export const createSession: SessionModule['createSession'] = (...args) => agentSession.createSession(...args);
export const loadSessionMessages: SessionModule['loadSessionMessages'] = (...args) => agentSession.loadSessionMessages(...args);
export const switchMessageVersion: SessionModule['switchMessageVersion'] = (...args) => agentSession.switchMessageVersion(...args);
export const deleteSession: SessionModule['deleteSession'] = async name => {
  // A chat working in the background must be stopped before it can be deleted.
  const live = hosts.find(name);
  if (live && !hosts.isActive(live) && live.processing()) throw new Error('This chat is still working. Stop it before deleting it.');
  const removed = await agentSession.deleteSession(name);
  if (removed) forgetChatEverywhere(name);
  return removed;
};

/** Everything the host keeps about a chat outside its saved messages. Used on delete and when an incognito chat ends. */
function forgetChatEverywhere(name: string): void {
  chatWindows.close(name); hosts.forget(name); sessionNotes.forget(name); nestedSessions.forget(name); pullRequests.forget(name); chatPullRequests.forget(name); chatModels.remove(name); remoteChats.delete(name); chatPlaces.forget(name);
  // What is remembered in memory about the chat goes with it.
  takenChatNames.delete(name); activity.forget(name); postTurn.forget(name); automaticChatTitles.forget(name); clearAutoDecisions(name);
  forgetBackgroundWork(name); forgetSpecialists(name); backgroundWake.forget(name); researchChats.delete(name);
}

/**
 * An incognito chat was left (`host` now shows another chat): its conversation already went with the
 * old agent, so forget what was kept beside it and delete the files staged for it.
 */
function forgetIncognitoChat(host: DesktopHost, name: string): void {
  host.session.releaseChat(name);
  forgetChatEverywhere(name);
  try { removeStagedAttachments(sessionStoreRoot(), name); } catch { /* best effort; nothing else points at them */ }
  incognitoChats.delete(name);
}
export { initAgent, setAgentMode, sendMessage, sendUserMessage, editMessage };
export const interruptAgent: TurnModule['interruptAgent'] = (...args) => turns.interruptAgent(...args);
/** Add a message to the open chat's running turn ("Add to this turn"). `sessionName` is the chat the message was written in. */
export function steerOpenChat(sessionName: unknown, id: string, text: string, attachments?: MessageAttachment[]): boolean {
  // A message is only ever delivered to the chat it was written in.
  assertOpenChat(sessionName, hosts.active.sessionName());
  return turns.steer(id, text, attachments);
}
/** Take back a message added to the open chat's running turn. */
export function withdrawOpenChatSteer(sessionName: unknown, id: string): boolean {
  assertOpenChat(sessionName, hosts.active.sessionName());
  return turns.withdrawSteer(id);
}
export const resolveQA: TurnModule['resolveQA'] = (...args) => turns.resolveQA(...args);
export const cancelQA: TurnModule['cancelQA'] = (...args) => turns.cancelQA(...args);
/** What "always allow" can be offered for a waiting approval, whichever chat is waiting on it. */
export function approvalSuggestion(id: string): { label: string } | null {
  const suggestion = approvalOwner(hosts, id).turns.allowSuggestion(id);
  // The window gets the button's text only; what would be saved is worked out by the host when it is clicked.
  return suggestion ? { label: suggestion.label } : null;
}

/** The user took that suggestion. False when the approval is gone or has nothing to offer. */
export function approveReadOnlyAlways(id: string): boolean {
  const allowed = approvalOwner(hosts, id).turns.allowReadOnlyAlways(id);
  // The approval is answered: everything that shows it as waiting is told, as for any other answer.
  if (allowed) {
    voicePresenceBus.clearPendingApproval(id);
    publishSessionActivity();
  }
  return allowed;
}

export function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
  // The approval may belong to a chat working in the background (the Crew answers those too).
  approvalOwner(hosts, id).turns.resolveApproval(id, choice);
  voicePresenceBus.clearPendingApproval(id);
  publishSessionActivity();
}

/**
 * Append a conversation turn produced outside an agent run (e.g. a native voice-call caption) to the
 * active chat. Queued while a turn runs; never splits a tool call from its result; publishes `agent:state`.
 */
export function appendExternalTurn(turn: ExternalTurn): ExternalTurnResult | null {
  const agent = agentSession.boot?.agent;
  if (!agent) return null;
  return externalTurns.append(agent, turn);
}
export const { runScheduleById, getScheduleRuns, viewScheduleRunById, clearViewingScheduleRun,
  saveScheduledTask, removeScheduledTask, getSchedules } = schedules;

function readState(): DesktopAgentState {
  const state = getCurrentState();
  if (!state) throw new Error('Agent not initialized');
  return state;
}

let settingsReloading = false;

function sessionStoreRoot(): string {
  return getDesktopAppRoot();
}

function getWindow() {
  return getPrimaryWindow();
}

function sendToWindow(channel: string, payload: unknown): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function emit(channel: string, payload: unknown): void {
  voicePresenceBus.onAgentEvent(channel, payload);
  sendToWindow(channel, payload);
}

function pushState(): void {
  const state = getCurrentState();
  if (state) emit('agent:state', state);
}

// A chat's usage, spending pause or wait for the provider changed: show it for the open chat.
let shownProviderWait = false;
onSessionRuntimeChange(sessionName => {
  if (agentSession.config?.sessionName !== sessionName) {
    // A background chat paused at a limit shows in the inbox.
    if (hosts.find(sessionName)) publishSessionActivity();
    return;
  }
  const waiting = !!sessionRuntimes().get(sessionName)?.providerWait;
  if (turns.processing && waiting !== shownProviderWait) {
    // A waiting chat says so instead of looking stuck on "thinking".
    emit('agent:processing', { processing: true, status: waiting ? `${RATE_LIMIT_WAIT_MESSAGE}...` : 'thinking...' });
  }
  shownProviderWait = waiting;
  pushState();
});

/** The user chose to continue the open chat past the spending limit that paused it. */
export function resumeBudget(): DesktopAgentState | null {
  const sessionName = agentSession.config?.sessionName;
  if (sessionName) sessionRuntimes().get(sessionName)?.gate.resume();
  return getCurrentState();
}

/** "Raise limit" on the open chat: raises the limit that paused it and lets it continue. */
export function raiseBudgetLimit(): DesktopAgentState | null {
  const sessionName = agentSession.config?.sessionName;
  if (sessionName) raiseReachedLimit(sessionName);
  pushState();
  return getCurrentState();
}

/** Limits changed in Settings: chats that are now within them continue. */
export function recheckBudgets(): void {
  sessionRuntimes().recheckAll();
}

// Automatically sync state whenever any subagent is registered, invokes a tool, or finishes
subscribeSubagentChanges(() => {
  pushState();
});

/** Select a workspace-specific Finance conversation without mixing its evidence with another business. */
export async function selectFinanceWorkspace(id: string): Promise<DesktopAgentState> {
  if (turns.processing) throw new Error('Wait for the current turn before switching Finance workspaces.');
  getFinanceStore().load(id);
  return initAgent(getDesktopAppRoot(), `finance-${id}`, 'finance', { coworkProjectId: undefined, appendSystemPrompt: '', connectedDirs: [] });
}

/** Capture the exact saved revision for the entire question, including all subsequent tool calls. */
export async function askFinance(id: string, revision: number, question: string): Promise<DesktopAgentState | null> {
  if (!agentSession.boot || !agentSession.config?.sessionName || agentSession.config.agentMode !== 'finance') throw new Error('Open the Finance agent first.');
  if (turns.processing) throw new Error(TURN_ALREADY_RUNNING);
  if (typeof question !== 'string' || !question.trim() || question.length > 20000) throw new Error('Enter a question up to 20,000 characters.');
  const workspace = getFinanceStore().load(id);
  if (workspace.revision !== revision) throw new Error('Workspace changed. Reload before asking Finance.');
  const sessionName = agentSession.config.sessionName;
  if (sessionName !== `finance-${id}`) throw new Error('Select this saved workspace before asking Finance.');
  bindFinanceWorkspace(sessionName, workspace);
  try {
    await sendMessage(`[Finance workspace ${workspace.name}; ID ${workspace.id}; revision ${workspace.revision}]\n${question}`);
  } finally {
    clearFinanceWorkspace(sessionName);
  }
  return getCurrentState();
}

/** Apply a mode to a chat: the host's config, the running agent's config, and the saved choice. */
function applyPermissionMode(mode: PermissionMode, session: SessionModule = agentSession): void {
  if (!session.config || !session.boot) return;
  session.config.permissionMode = mode;
  // Core reads the mode from the agent's own config when it decides an approval.
  session.boot.agent.config.permissionMode = mode;
  setCoworkPermissionMode(mode);
  pushState();
}

/**
 * Turn Research on or off for the open chat. It applies from the chat's next turn and stays until
 * turned off; only kinds of chat that can research (`canResearch`) take it.
 */
export function setResearch(on: unknown): DesktopAgentState {
  const config = agentSession.config;
  const agent = agentSession.boot?.agent;
  if (!config || !agent) throw new Error('Agent not initialized');
  if (typeof on !== 'boolean') throw new Error('Invalid research choice.');
  if (on && !canResearch(config.agentMode)) throw new Error('Research is available in Chat, Code and Cowork chats.');
  const name = config.sessionName || 'default';
  if (on) researchChats.add(name); else researchChats.delete(name);
  // The chat's config and its agent's are separate objects; both decide the next turn.
  config.research = on;
  agent.config.research = on;
  pushState();
  return readState();
}

export async function setPermissionMode(mode: PermissionMode): Promise<DesktopAgentState> {
  if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');
  applyPermissionMode(normalizePermissionMode(mode));
  return readState();
}

// An approved plan ends Plan mode from inside core; follow it for that chat, open or in the background.
onPermissionModeChange(({ sessionName, mode }) => {
  const host = hosts.find(sessionName);
  if (host) applyPermissionMode(mode, host.session);
});

export function listSlashCommands(): SlashCommandInfo[] {
  if (!agentSession.boot) return [];
  return agentSession.boot.pluginHost.registry.listCommands().map((cmd) => ({
    name: cmd.name,
    aliases: cmd.aliases,
    help: cmd.help,
    usage: cmd.usage,
  }));
}

export function listSkills(): SkillInfo[] {
  const root = agentSession.config?.projectRoot ?? getDesktopAppRoot();
  const registry = createSkillRegistry(root, agentSession.boot?.agent.pluginSkills);
  return skillInfoForRole(registry.listAll(), agentSession.boot?.agent.role ?? 'chat', agentSession.config ?? undefined);
}

/** Resolve recovery settings against the workspace being initialized, even before a boot is published. */
export function getCurrentWorkspaceRoot(): string {
  return agentSession.config?.projectRoot ?? getDesktopAppRoot();
}

/**
 * A one-off request to the open chat's model with text and images, no tools and nothing added to
 * the chat. Used for work that is not a turn (drafting a skill from a recording).
 */
export async function askOpenChatModel(content: Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>): Promise<string> {
  const config = agentSession.config;
  if (!config) throw new Error('Open a chat first: the draft is written by its model.');
  const model = createChatModel({ ...config, stream: false });
  return extractTextContent((await model.invoke([{ role: 'user', content }])).content);
}

/** The saved machine the open chat works on, or null for a chat on this computer. */
export function currentRemoteConnection(): RemoteConnection | null {
  return agentSession.config?.remote?.connection ?? null;
}

/** The workspace of the open Code chat when it is the chat that asked; index calls never take a path from the window. */
function openCodeWorkspace(sessionName: unknown) {
  if (agentSession.config?.agentMode !== 'build' || !agentSession.boot) throw new Error('Open a Code chat in a project folder first.');
  if (typeof sessionName !== 'string' || sessionName !== agentSession.boot.agent.sessionName) throw new Error('The open chat changed. Open the project panel again.');
  return agentSession.boot.agent.workspace;
}

export async function manageOpenCodeIndex(action: unknown, sessionName: unknown) {
  return controlCodeIndex(openCodeWorkspace(sessionName), parseCodeIndexAction(action));
}

export async function searchOpenCodeIndex(request: unknown, sessionName: unknown) {
  return searchCodeIndex(openCodeWorkspace(sessionName), request);
}

export async function browseOpenCodeIndex(request: unknown, sessionName: unknown) {
  return browseCodeIndex(openCodeWorkspace(sessionName), request);
}

export function watchOpenCodeIndex(sessionName: unknown, listener: (status: CodeIndexStatus) => void) {
  return watchCodeIndex(openCodeWorkspace(sessionName), listener);
}

export function getCurrentState(): DesktopAgentState | null {
  if (!agentSession.boot || !agentSession.config) return null;
  return {
    ...projectAgentState(agentSession.boot.agent, agentSession.config, sessionStoreRoot(), schedules.viewingScheduleRun, agentSession.branches),
    processing: turns.processing,
    liveTurn: turns.liveTurnForNewViewer(),
    sideChatGeneration: sideChat.generation,
    worktree: worktrees.state(),
    remote: agentSession.config?.remote ? { machine: agentSession.config.remote.connection.name, folder: agentSession.config.remote.folder } : undefined,
    sessionNotes: sessionNotes.state(agentSession.config.sessionName),
    incognito: agentSession.config.incognito === true,
    research: agentSession.config.research === true,
  };
}

/**
 * Start a Code chat whose folder is on a saved machine. The folder is checked on the machine first
 * (one harmless command); the machine is copied into the chat so later edits or removal of the
 * saved entry cannot change where this chat works.
 */
export async function startRemoteChat(id: unknown, folder: unknown): Promise<DesktopAgentState | null> {
  const { connection, folder: checked } = await remoteHost.prepareChat(id, folder);
  const name = uniqueCodeChatName();
  remoteChats.set(name, { connection, folder: checked });
  try {
    await agentSession.createSession('build', name, { keepWorkspace: true });
  } catch (error) {
    remoteChats.delete(name);
    throw error;
  }
  return getCurrentState();
}
