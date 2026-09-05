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
import type { ChatMessage,DesktopAgentState,SkillInfo,SlashCommandInfo } from '../shared/types.js';
import { createSkillRegistry } from '@flexcrew/core';
import { ExternalTurnWriter, type ExternalTurn, type ExternalTurnResult } from '@flexcrew/core/agent/lifecycle/externalTurns.js';
import {
setCoworkPermissionMode
} from '@flexcrew/core/services/cowork/coworkPrefsStore.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import { normalizePermissionMode } from '@flexcrew/core/services/agent/approvalPolicy.js';
import { onPermissionModeChange } from '@flexcrew/core/services/agent/permissionMode.js';
import { RATE_LIMIT_WAIT_MESSAGE } from '@flexcrew/core/services/llm/providerLimiter.js';
import { onSessionRuntimeChange, raiseReachedLimit, sessionRuntimes, sessionUsageUsd, setSessionCostCap } from './agentHost/sessionRuntimes.js';
import { SessionHostRegistry, type SessionHostLike } from './agentHost/sessionHostRegistry.js';
import { buildSessionActivity, type SessionActivity } from '../shared/sessionActivity.js';
import { describeBudgetBreach } from '@flexcrew/core/services/budget/usageBudget.js';
import { configureTools } from '@flexcrew/core/tools/registry.js';
import { setParentAgentContext } from '@flexcrew/core/agent/parentContext.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { Notification, shell } from 'electron';
import { cleanSuggestion, suggestionPrompt } from '@flexcrew/core/services/suggestions/promptSuggestion.js';
import { askWithModel } from '@flexcrew/core/services/agent/safetyCheck.js';
import { createChatModel } from '@flexcrew/core/llm/factory.js';
import { extractTextContent } from '@flexcrew/core/utils/messageContent.js';
import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { getCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import { WorktreeIndex } from '@flexcrew/core/services/worktree/worktreeIndex.js';
import type { WorktreeWork } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import { createWorktreeHost } from './worktrees/worktreeHost.js';
import { createSessionNotesHost } from './sessions/sessionNotesHost.js';
import { createRemoteChats } from './remote/remoteChats.js';
import { remoteHost } from './remote/remoteHost.js';
import { createPullRequestHost } from './git/pullRequestHost.js';
import type { PullRequestDeps } from '@flexcrew/core/services/git/pullRequestService.js';
import type { GitHostKind } from '@flexcrew/core/services/git/gitHost.js';
import { startPullRequestMonitor } from './git/prMonitor.js';
import { createIssueHost } from './git/issueHost.js';
import { createRaceHost } from './race/raceHost.js';
import { createVoiceTaskHost } from './voice/voiceTaskHost.js';
import { createTimelineHost } from './timeline/timelineHost.js';
import { decideAutoDesignCheck } from '@flexcrew/core/services/design/autoCheck.js';
import { listHandoffPackages, readRoutes } from '@flexcrew/core/services/design/designRoutes.js';
import { devServersOf } from '@flexcrew/core/services/preview/runtime.js';
import { buildTimeline } from '@flexcrew/core/services/timeline/timeline.js';
import { createTriggeredRuns } from './schedules/triggeredRuns.js';
import { AUTOMATION_LIMITS, AutomationStore, type ScheduleAutomation } from '@flexcrew/core/services/schedule/automation.js';
import { MAX_SNAPSHOTS } from '@flexcrew/core/services/agent/editSnapshotStore.js';
import { lstatSync, readFileSync } from 'node:fs';
import { getStorageProvider } from '@flexcrew/core';
import { getRemoteTestRunManager, getTestRunManager } from '@flexcrew/core/services/testing/runtime.js';
import { nodeRemoteExec } from '@flexcrew/core/services/remote/remoteExec.js';
import { readRemoteTestCommands } from './tests/remoteTestCommands.js';
import { lastTestCounts } from '@flexcrew/core/services/testing/testReports.js';
import { RaceStore } from '@flexcrew/core/services/race/raceGroup.js';
import { ChatModelStore, withChatModel } from '@flexcrew/core/services/settings/chatModel.js';
import { canUseWorktree, findSessionWorktree } from '@flexcrew/core/services/worktree/sessionWorktrees.js';
import { gitChanges } from '@flexcrew/core/services/review/changes.js';
import { freshSessionName, sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import { validateExistingAttachments } from './attachmentValidation.js';
import { stageAttachmentBlobs } from './attachmentHandlers.js';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import { gitHostTokens } from './git/gitHostTokensRuntime.js';
import { gitHostAdapter, nodeCliRunner } from '@flexcrew/core/services/git/runtime.js';
import { SessionInbox, labelFromFirstMessage, setSessionDirectory } from '@flexcrew/core/services/sessions/sessionDirectory.js';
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
import { MAX_EDIT_LENGTH } from '../shared/limits.js';

/** A message typed in the chat beside the open one is bounded like any other typed message. */
const MAX_EDIT_LENGTH_FOR_BESIDE = MAX_EDIT_LENGTH;

/** Whether a turn, side chat, scheduled run or settings reload is in progress. */
export function isHostBusy(): boolean {
  return turns.processing || turns.sideTurnActive || schedules.hasActiveRuns || settingsReloading;
}

export function assertSettingsIdle(): void {
  // Background chats count too: a settings reload rebuilds models and connectors under them.
  if (hosts.running().length > 0 || schedules.hasActiveRuns || settingsReloading) throw new Error('Wait for the current task or settings update to finish before changing settings.');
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

export function publishSettingsState(): void { pushState(); }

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
type SessionModule = ReturnType<typeof createDesktopSession>;
type TurnModule = ReturnType<typeof createDesktopTurns>;
interface DesktopHost extends SessionHostLike {
  session: SessionModule;
  turns: TurnModule;
}

/** Modes whose chats can work in the background. Design and Diagram bind their canvas to the tool
 * call (`DesignCanvasStore.run`), Finance binds its workspace per chat and DataHub works on its page
 * out of view (`createAgentBrowserBridge`), so every chat kind keeps nothing process-wide. */
const BACKGROUND_MODES: ReadonlySet<AgentMode> = new Set<AgentMode>(['build', 'cowork', 'chat', 'design', 'diagram', 'finance', 'datahub']);
const lastSessions: Partial<Record<AgentMode, string>> = {};

function createHost(): DesktopHost {
  const host = {
    sessionName: () => host.session.config?.sessionName,
    processing: () => host.turns.processing,
    canPark: () =>
      BACKGROUND_MODES.has(host.session.config?.agentMode ?? 'build') &&
      // A local CLI turn, a side chat and a scheduled run each use something only one chat can hold.
      !host.turns.localToolTurn && !host.turns.sideTurnActive && !schedules.hasActiveRuns && !settingsReloading,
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
    resolveCodeFolder: (name, fallback) => worktrees.resolveFolder(name, fallback),
    withRemote: config => remoteChats.resolve(config.sessionName || 'default'),
    withChatModel: config => withChatModel(config, desktopSettings.store.read(), chatModels.get(config.sessionName || 'default')),
    routeInit: (_self, args) => routeInit(host, args),
    isBeside: () => hosts.isBeside(host) || hosts.isDetached(host),
  });
  host.turns = createDesktopTurns({
    session: host.session,
    emit: (channel, payload) => hostEmit(host, channel, payload),
    pushState: pushIfOpen,
    hasWorkspaceFolder: mode => workspaces.hasWorkspaceFolder(mode),
    isReloadingSettings: () => settingsReloading,
    isSecondary: () => hosts.isBeside(host) || hosts.isDetached(host),
    trackTurn: work => externalTurns.track(work),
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
  if (!host.processing() && !hosts.find(sessionName)) return undefined;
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
  host.turns.installHandlers();
  if (agent) {
    // Code that runs without a tool-call context falls back to these process-wide values.
    configureTools(agent.workspace);
    setParentAgentContext({ agent, role: agent.role, agentMode: agent.agentMode });
  }
  pushState();
  emit('agent:processing', { processing: host.processing(), status: host.processing() ? 'working...' : undefined });
  host.turns.replayPendingInteractions();
}

/** Events of the open chat go to the window; a background chat only updates the activity summary. */
function hostEmit(host: DesktopHost, channel: string, payload: unknown): void {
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
    if (channel === 'agent:turn-complete') { void suggestNextPrompt(host); void autoDesignCheck(host); }
    return;
  }
  if (channel === 'agent:approval-needed' || channel === 'agent:qa-needed') notifyBackgroundWaiting(host);
  // Its turn ended: release the host once the turn has finished unwinding.
  if (!host.processing()) setImmediate(() => hosts.settle(host));
  publishSessionActivity();
}

/** Automatic design checks sent since the user last wrote in each chat. */
const autoCheckAttempts = new Map<string, number>();

/**
 * After a turn that changed files, when the user turned it on: ask the open chat to check the
 * build against the design (see core `services/design/autoCheck.ts`). The message goes through the
 * renderer's normal queue, like a typed one. Quiet in every other case.
 */
async function autoDesignCheck(host: DesktopHost): Promise<void> {
  try {
    const agent = host.session.boot?.agent;
    const sessionName = host.sessionName();
    const config = host.session.config;
    if (!agent || !sessionName || !config || config.remote || (config.agentMode ?? 'build') !== 'build') return;
    if (!desktopSettings.store.read().preferences.autoDesignCheck || schedules.viewingScheduleRun) return;
    const root = agent.workspace.root;
    const packages = listHandoffPackages(root);
    const routes = packages[0] ? readRoutes(packages[0].dir) : {};
    const messages = agent.context.state.messages;
    const lastTurn = buildTimeline(messages, agent.editSnapshots.all(), { snapshotsDropped: false }).at(-1);
    const lastUser = messages.findLast(message => message.getType() === 'human');
    const decision = decideAutoDesignCheck({
      enabled: true,
      hasHandoffPackage: packages.length > 0,
      previewRunning: devServersOf(sessionName).some(server => server.running),
      routedScreens: Object.keys(routes).length,
      changedFiles: lastTurn?.files?.length ?? 0,
      lastUserText: typeof lastUser?.content === 'string' ? lastUser.content : '',
      attemptsSoFar: autoCheckAttempts.get(sessionName) ?? 0,
    });
    if (!decision || !hosts.isActive(host) || host.processing()) return;
    autoCheckAttempts.set(sessionName, decision.attempts);
    emit('pr:event', { kind: 'fix', sessionName, text: decision.text });
  } catch {
    // A check is a convenience; failing to start one is not an error the user needs to see.
  }
}

/**
 * After an answer, ask the chat's model what the user is likely to send next and offer it as ghost
 * text. Best effort: skipped when turned off, during a voice call, and whenever the chat has moved
 * on by the time the answer arrives. A slash command is not an answer and gets no suggestion.
 */
async function suggestNextPrompt(host: DesktopHost): Promise<void> {
  const agent = host.session.boot?.agent;
  const sessionName = host.sessionName();
  if (!agent || !sessionName) return;
  try {
    if (!desktopSettings.store.read().preferences.promptSuggestions || voicePresenceBus.snapshot().callActive) return;
    const messages = agent.context.state.messages
      .filter(message => message.getType() === 'human' || message.getType() === 'ai')
      .map(message => ({ role: message.getType() === 'human' ? 'user' as const : 'assistant' as const, text: typeof message.content === 'string' ? message.content : '' }));
    if (messages.findLast(message => message.role === 'user')?.text.trim().startsWith('/')) return;
    const prompt = suggestionPrompt(messages);
    if (!prompt) return;
    const count = agent.context.state.messages.length;
    const text = cleanSuggestion(await askWithModel(agent, desktopSettings.store.read().preferences.suggestionModel, prompt));
    // Only for the chat that is still open, idle and where nothing new was said meanwhile.
    if (!text || !hosts.isActive(host) || host.processing() || host.sessionName() !== sessionName || agent.context.state.messages.length !== count) return;
    emit('agent:prompt-suggestion', { sessionName, text });
  } catch {
    // A suggestion is a convenience; failing to get one is not an error the user needs to see.
  }
}

function notifyBackgroundWaiting(host: DesktopHost): void {
  if (!Notification.isSupported()) return;
  new Notification({ title: 'A chat is waiting for you', body: 'A chat working in the background needs your answer before it can continue.' }).show();
  void host;
}

/** Per-chat Git worktrees for Code chats (rules in `worktrees/worktreeHost.ts`). */
const worktrees = createWorktreeHost({
  index: new WorktreeIndex(join(getFlexCrewHome(), 'worktrees.json')),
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
    };
  },
  accessOf: sessionName => {
    const chat = remoteChats.get(sessionName);
    return chat ? remoteRepoAccess(spawnSyncRemote(chat.connection, () => sshOptionsFor(chat.connection))) : localRepoAccess;
  },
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
  if (typeof sessionName !== 'string' || !sessionName || sessionName.length > 255) throw new Error('Invalid chat name.');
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
function repoAccessFor(config: { remote?: { connection: RemoteConnection } } | null | undefined): RepoAccess {
  return config?.remote ? remoteRepoAccess(spawnSyncRemote(config.remote.connection, () => sshOptionsFor(config.remote!.connection))) : localRepoAccess;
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
  openExternal: url => { void shell.openExternal(url); },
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
});
startPullRequestMonitor(pullRequests);

/** Chats that have their own model (race candidates); every other chat uses the default from Settings. */
const remoteChats = createRemoteChats(join(getFlexCrewHome(), 'remote-chats.json'), getFlexCrewHome());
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
  startTurn: text => new Promise<boolean>(resolve => {
    let settled = false;
    const done = (started: boolean) => { if (settled) return; settled = true; clearInterval(timer); resolve(started); };
    const timer = setInterval(() => { if (turns.processing) done(true); }, 50);
    void sendUserMessage(text).then(started => done(started === true), () => done(false));
  }),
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

/** How to reach a race candidate's files: on its machine when it has one, else here. */
function candidateAccess(sessionName: string): RepoAccess {
  const chat = remoteChats.get(sessionName);
  return chat ? remoteRepoAccess(spawnSyncRemote(chat.connection, () => sshOptionsFor(chat.connection))) : localRepoAccess;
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

/** "In a new chat" for a task spoken in a voice call: starts in the background and the call stays where it is. */
export const voiceTasks = createVoiceTaskHost({
  current: () => {
    const config = agentSession.config;
    if (!config || schedules.viewingScheduleRun) return null;
    return { name: config.sessionName || 'default', mode: config.agentMode ?? 'build', remote: !!config.remote };
  },
  // A new chat needs a free slot of its own; the open chat's slot (if it works) is not free.
  atCap: () => hosts.running().length >= desktopSettings.store.read().preferences.maxRunningSessions,
  newChatName: mode => uniqueChatName(mode as AgentMode),
  createChat: async (mode, name) => { await agentSession.createSession(mode as AgentMode, name, { keepWorkspace: true }); },
  // A turn resolves when it ends; the voice task only needs to know it is running.
  startTurn: text => new Promise<boolean>(resolve => {
    let settled = false;
    const done = (started: boolean) => { if (settled) return; settled = true; clearInterval(timer); resolve(started); };
    const timer = setInterval(() => { if (turns.processing) done(true); }, 50);
    void sendMessage(text).then(started => done(started === true), () => done(false));
  }),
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
});
setSessionDirectory(sessionNotes.directory);

/**
 * Chats the user can show beside the open one. This is the cross-chat directory (same kind of
 * chat, not archived, bounded text of the last messages), so a chat shown beside another is exactly
 * what an agent could read with `read_session`. Read only: the open chat stays the only one that
 * can be written to.
 */
export async function listChatViews(): Promise<import('../shared/types/chatView.js').ChatViewListItem[]> {
  const from = hosts.active.sessionName();
  if (!from) return [];
  // Between two chats of the same kind (Code or Cowork) the chat beside can be written to; any other is shown read only.
  const writable = (name: string) => canWriteBeside(from, name);
  return (await sessionNotes.directory.list(from)).map(({ name, title, working }) => ({ name, title, working, writable: writable(name) }));
}

export async function readChatView(target: unknown): Promise<import('../shared/types/chatView.js').ChatViewSnapshot | null> {
  const from = hosts.active.sessionName();
  if (!from || typeof target !== 'string' || !target || target.length > 255) return null;
  const messages = await sessionNotes.directory.read(from, target, 20);
  if (!messages) return null;
  const entry = (await sessionNotes.directory.list(from)).find(item => item.name === target);
  return entry ? { name: entry.name, title: entry.title, working: entry.working, writable: canWriteBeside(from, entry.name), messages } : null;
}

/** Whether the chat `name` can be written to beside the open chat `from`: both Code chats, or both Cowork chats. */
function canWriteBeside(from: string, name: string): boolean {
  const mode = sessionModeForName(from);
  return (mode === 'build' || mode === 'cowork') && sessionModeForName(name) === mode;
}

/** State of the chat shown beside the open one, from its own host. */
function besideStateOf(host: DesktopHost): DesktopAgentState | null {
  const { boot, config } = host.session;
  if (!boot || !config) return null;
  return {
    ...projectAgentState(boot.agent, config, sessionStoreRoot(), undefined, host.session.branches),
    processing: host.turns.processing,
  };
}

function pushWindowState(host: DesktopHost): void {
  const state = besideStateOf(host);
  if (state) chatWindows.send(state.sessionName, 'agent:state', state);
}

function pushBesideState(host: DesktopHost): void {
  const state = besideStateOf(host);
  if (state) sendToWindow('beside:event', { sessionName: state.sessionName, channel: 'agent:state', payload: state });
}

/** The chat shown beside the open one was taken (opened here, or moved to its own window): the pane stops showing it. */
function besideTaken(name: string): void {
  sendToWindow('beside:taken', { sessionName: name });
}

/** The chat shown beside the open one, for a call addressed to `name`; anything else is refused. */
function besideHostFor(name: unknown): DesktopHost {
  const host = hosts.beside;
  if (!host || typeof name !== 'string' || host.sessionName() !== name) throw new Error('That chat is not shown beside this one.');
  return host;
}

/**
 * Show a chat beside the open one and make it writable. It gets its own host, exactly like a
 * chat working in the background, so it never takes over the open chat's agent, folder, browser or
 * schedules (`isBeside` in the session module). Between two Code chats or two Cowork chats; any
 * other chat is shown read only.
 */
export async function openBesideChat(name: unknown): Promise<DesktopAgentState> {
  const open = hosts.active.sessionName();
  if (!open) throw new Error('Open a chat first.');
  if (typeof name !== 'string' || !name || name.length > 255) throw new Error('Invalid chat name.');
  if (!canWriteBeside(open, name)) throw new Error('Only a Code chat beside a Code chat, or a Cowork chat beside a Cowork chat, can be used.');
  if (!(await agentSession.listSessions()).some(chat => chat.name === name && !chat.archived)) throw new Error('That chat is not available.');
  const { host, reused } = hosts.openBeside(name);
  if (!reused) {
    try {
      await host.session.loadBesideChat(name);
    } catch (error) {
      hosts.closeBeside();
      throw error;
    }
  }
  const state = besideStateOf(host);
  if (!state) throw new Error('That chat could not be opened.');
  return state;
}

/**
 * Show a Code or Cowork chat in its own window. The window is bound to the chat here and writes to it through
 * its own host, exactly like the chat beside the open one; the main window does not open it as well
 * while the window is up (opening it from the list brings the window forward). A chat the main
 * window has open has to be closed there first. Closing the window releases an idle chat and leaves
 * a working one running in the background.
 */
export async function openChatWindow(name: unknown): Promise<void> {
  const open = hosts.active.sessionName();
  if (!open) throw new Error('Open a chat first.');
  if (typeof name !== 'string' || !name || name.length > 255) throw new Error('Invalid chat name.');
  if (sessionModeForName(name) !== 'build' && sessionModeForName(name) !== 'cowork') throw new Error('Only Code and Cowork chats can be shown in their own window.');
  if (name === open) throw new Error('This chat is open here. Open another chat first, then show this one in its own window.');
  if (hosts.isDetachedName(name)) { chatWindows.focus(name); return; }
  const chat = (await agentSession.listSessions()).find(entry => entry.name === name && !entry.archived);
  if (!chat) throw new Error('That chat is not available.');
  const fromBeside = hosts.besideName() === name;
  const { host, reused } = hosts.openDetached(name);
  if (fromBeside) besideTaken(name);
  if (!reused) {
    try {
      await host.session.loadBesideChat(name);
    } catch (error) {
      hosts.closeDetached(name);
      throw error;
    }
  }
  chatWindows.open(name, chat.title || name.replace(/-/g, ' '), () => hosts.closeDetached(name));
}

/** The chat a chat window is bound to; any other sender has none. */
function windowHostFor(contents: Electron.WebContents): DesktopHost {
  const chat = chatWindows.chatOf(contents);
  const host = chat ? hosts.detached(chat) : undefined;
  if (!host) throw new Error('This window is not showing a chat.');
  return host;
}

export function getChatWindowState(contents: Electron.WebContents): DesktopAgentState | null {
  return besideStateOf(windowHostFor(contents));
}

/** Stage files for the chat this window is bound to (the page never names a chat). */
export function stageChatWindowFiles(contents: Electron.WebContents, blobs: unknown): MessageAttachment[] {
  const name = windowHostFor(contents).sessionName();
  if (!name) throw new Error('This window has no chat.');
  return stageAttachmentBlobs(name, blobs);
}

export async function sendChatWindowMessage(contents: Electron.WebContents, text: unknown, attachments?: unknown): Promise<{ started: boolean; state: DesktopAgentState | null }> {
  const host = windowHostFor(contents);
  // Files must already be staged for the chat this window is bound to.
  const staged = validateExistingAttachments(attachments, host.sessionName() ?? '');
  if (typeof text !== 'string' || text.length > MAX_EDIT_LENGTH_FOR_BESIDE || (!text.trim() && !staged?.length)) throw new Error('Invalid message.');
  if (!hosts.canStart(host)) {
    const cap = desktopSettings.store.read().preferences.maxRunningSessions;
    throw new Error(`${cap} chats are already working. Wait for one to finish or stop it, then send again.`);
  }
  return { started: await host.turns.sendUserMessage(text, undefined, staged?.length ? staged : undefined), state: besideStateOf(host) };
}

export function interruptChatWindow(contents: Electron.WebContents): void {
  windowHostFor(contents).turns.interruptAgent();
}

export function resolveChatWindowApproval(contents: Electron.WebContents, id: unknown, choice: unknown): void {
  if (typeof id !== 'string' || (choice !== 'once' && choice !== 'always' && choice !== 'deny')) throw new Error('Invalid answer.');
  windowHostFor(contents).turns.resolveApproval(id, choice);
}

/** "Open in the app" from a chat window: close the window and open the chat in the main window. */
export function openChatWindowInApp(contents: Electron.WebContents): void {
  const chat = chatWindows.chatOf(contents);
  if (!chat) throw new Error('This window is not showing a chat.');
  chatWindows.close(chat);
  // The window reports closing a moment later; the chat must be released now, or the main window refuses to open it.
  hosts.closeDetached(chat);
  focusPrimaryWindow();
  sendToPrimaryWindow('chat-window:open-in-main', { sessionName: chat });
}

/** Stop showing the chat beside the open one. A working chat keeps going in the background. */
export function closeBesideChat(): void {
  hosts.closeBeside();
}

/** The chat shown beside the open one, as it stands now. */
export function getBesideState(name: unknown): DesktopAgentState | null {
  const host = hosts.beside;
  return host && host.sessionName() === name ? besideStateOf(host) : null;
}

/** Send a message to the chat shown beside the open one. Refused at the cap on working chats. */
export async function sendBesideMessage(name: unknown, text: unknown, attachments?: unknown): Promise<boolean> {
  const host = besideHostFor(name);
  // Files must already be staged for exactly this chat; anything else is refused, never sent.
  const staged = typeof name === 'string' ? validateExistingAttachments(attachments, name) : undefined;
  if (typeof text !== 'string' || text.length > MAX_EDIT_LENGTH_FOR_BESIDE || (!text.trim() && !staged?.length)) throw new Error('Invalid message.');
  if (!hosts.canStart(host)) {
    const cap = desktopSettings.store.read().preferences.maxRunningSessions;
    throw new Error(`${cap} chats are already working. Wait for one to finish or stop it, then send again.`);
  }
  return host.turns.sendUserMessage(text, undefined, staged?.length ? staged : undefined);
}

export function interruptBesideChat(name: unknown): void {
  besideHostFor(name).turns.interruptAgent();
}

export function resolveBesideApproval(name: unknown, id: unknown, choice: unknown): void {
  if (typeof id !== 'string' || (choice !== 'once' && choice !== 'always' && choice !== 'deny')) throw new Error('Invalid answer.');
  besideHostFor(name).turns.resolveApproval(id, choice);
}

/** Remove a note from the open chat's inbox (read, or passed on to the assistant). */
export function dismissSessionNote(noteId: unknown): DesktopAgentState | null {
  sessionNotes.dismiss(agentSession.config?.sessionName, noteId);
  return readState();
}

/** Let the open chat refuse (or accept again) messages from other chats. */
export function setSessionNotesBlocked(blocked: unknown): DesktopAgentState | null {
  sessionNotes.setBlocked(agentSession.config?.sessionName, blocked);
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
  for (const host of hosts.all()) void host.session.disposeBoot().catch(() => undefined);
  for (const name of hosts.secondary().flatMap(host => host.sessionName() ?? [])) chatWindows.close(name);
  clearInterval(triggerTimer);
}

/** Approvals waiting in every chat that has a host (the open one included), with the chat each belongs to. */
function waitingApprovals(): Array<{ sessionName: string; id: string; type: string; details: string }> {
  return [hosts.active, ...hosts.parked(), ...hosts.secondary()].flatMap(host => host.turns.pendingInteractions().flatMap(item => (
    item.kind === 'approval' ? [{ sessionName: host.sessionName() ?? '', id: item.id, type: item.type, details: item.details }] : []
  )));
}

/** Chat titles for the Crew's notices (it has no session list of its own); refreshed whenever activity is published. */
const chatTitles = new Map<string, string>();
voicePresenceBus.setChatLabeler(name => chatTitles.get(name) || untitledChatLabel(name));
let activitySequence = 0;

/** What the Crew calls a chat that has no title yet (names are timestamps, which say nothing). */
function untitledChatLabel(name: string): string {
  if (name.startsWith('cowork')) return 'Cowork chat';
  if (name.startsWith('chat')) return 'Chat';
  return 'Code chat';
}

function publishSessionActivity(): void {
  emit('agent:session-activity', getSessionActivity());
  const sequence = ++activitySequence;
  // The Crew words its notices with chat titles, so they are read before it hears the news; a newer update wins.
  void agentSession.listSessions()
    .then(async list => {
      for (const chat of list) {
        if (chat.title) { chatTitles.set(chat.name, chat.title); continue; }
        // No title: the start of what the chat was asked, read once per chat.
        if (chatTitles.get(chat.name) || chat.messageCount === 0) continue;
        const label = labelFromFirstMessage(await agentSession.loadSessionMessages(chat.name).catch(() => []));
        chatTitles.set(chat.name, label ?? '');
      }
    })
    .catch(() => undefined)
    .finally(() => {
      // Read when the titles are in, so an approval that arrived meanwhile is not lost.
      if (sequence === activitySequence) voicePresenceBus.setChatActivity(getSessionActivity(), waitingApprovals(), hosts.active.sessionName());
    });
}

/** Stop a chat's turn by name (the open chat or one working in the background). */
export function interruptSession(sessionName: unknown): SessionActivity {
  if (typeof sessionName !== 'string') throw new Error('Invalid chat name.');
  hosts.find(sessionName)?.turns.interruptAgent();
  return getSessionActivity();
}

// Forwarders: each call goes to the chat that is open at that moment.
const initAgent: SessionModule['initAgent'] = (...args) => agentSession.initAgent(...args);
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
const sendUserMessage: TurnModule['sendUserMessage'] = async (...args) => (mayStartTurn() ? turns.sendUserMessage(...args) : false);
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
export const switchSession: SessionModule['switchSession'] = (...args) => agentSession.switchSession(...args);
export const createSession: SessionModule['createSession'] = (...args) => agentSession.createSession(...args);
export const loadSessionMessages: SessionModule['loadSessionMessages'] = (...args) => agentSession.loadSessionMessages(...args);
export const switchMessageVersion: SessionModule['switchMessageVersion'] = (...args) => agentSession.switchMessageVersion(...args);
export const deleteSession: SessionModule['deleteSession'] = async name => {
  // A chat working in the background must be stopped before it can be deleted.
  const live = hosts.find(name);
  if (live && !hosts.isActive(live) && live.processing()) throw new Error('This chat is still working. Stop it before deleting it.');
  const removed = await agentSession.deleteSession(name);
  if (removed) { chatWindows.close(name); hosts.forget(name); sessionNotes.forget(name); pullRequests.forget(name); chatModels.remove(name); remoteChats.delete(name); }
  return removed;
};
export { initAgent, setAgentMode, sendMessage, sendUserMessage, editMessage };
export const interruptAgent: TurnModule['interruptAgent'] = (...args) => turns.interruptAgent(...args);
export const resolveQA: TurnModule['resolveQA'] = (...args) => turns.resolveQA(...args);
export const cancelQA: TurnModule['cancelQA'] = (...args) => turns.cancelQA(...args);
export function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
  // The approval may belong to a chat working in the background (the Crew answers those too).
  const owner = [hosts.active, ...hosts.parked()].find(host => host.turns.pendingInteractions().some(item => item.kind === 'approval' && item.id === id));
  (owner ?? hosts.active).turns.resolveApproval(id, choice);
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

export function getCurrentState(): DesktopAgentState | null {
  if (!agentSession.boot || !agentSession.config) return null;
  return {
    ...projectAgentState(agentSession.boot.agent, agentSession.config, sessionStoreRoot(), schedules.viewingScheduleRun, agentSession.branches),
    processing: turns.processing,
    sideChatGeneration: sideChat.generation,
    worktree: worktrees.state(),
    remote: agentSession.config?.remote ? { machine: agentSession.config.remote.connection.name, folder: agentSession.config.remote.folder } : undefined,
    sessionNotes: sessionNotes.state(agentSession.config.sessionName),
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
