import { sessionRuntimes } from './sessionRuntimes.js';
import { setLocalAgentRunner } from '@flexcrew/core/llm/localAgent.js';
import { setModelSetupHint } from '@flexcrew/core/llm/factory.js';
import { runLocalAgent } from '../localAgents/runner.js';
import { desktopSettings } from '../settings/settingsService.js';
import { setProviderCredentialResolver } from '@flexcrew/core/llm/credentials.js';
import { setMarketDataConfigResolver } from '@flexcrew/core/services/finance/markets/runtime.js';
import { setFlexCrewSettingsResolver } from '@flexcrew/core/config/env.js';
import { dataHubBrowser } from '../browser/datahubBrowser.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import { closeAppControlForOwner } from '@flexcrew/core/services/appControl/runtime.js';
import { canStartIncognito } from '@flexcrew/core/services/session/incognito.js';
import { closeDevServersForOwner } from '@flexcrew/core/services/preview/runtime.js';
import { closeTerminalsForOwner } from '@flexcrew/core/services/terminal/runtime.js';
import { closeTestRunsForOwner } from '@flexcrew/core/services/testing/runtime.js';
import { getBrowserAccessPolicy } from '@flexcrew/core/services/browser/background/bridge.js';
import { clipboard, Notification } from 'electron';
import { openExternalSafe } from '../safeExternal.js';
import {
  clearFinanceWorkspace,
  providerCatalog,
  type ProviderId,
  getFinanceStore,
  setDesktopBridge,
  setDesktopControlBridge,
  setVmBridge,
  bootstrapAgent,
  getStorageProvider,
  type SessionStorageProvider,
  isCoworkSessionName,
  projectIdFromCoworkSession,
  getCoworkPermissionMode,
  buildCoworkProjectSystemPrompt,
  isCoworkFolderGranted,
  getCoworkWorkspaceFolder,
  getCoworkConnectedDirs,
  clearCoworkWorkspace,
  getCodeWorkspaceFolder,
  clearCodeWorkspace,
  getDesignWorkspaceFolder,
  setDesignWorkspaceFolder,
  getDiagramWorkspaceFolder,
  setDiagramWorkspaceFolder,
  DesignCanvasStore,
  DiagramStore,
  clearSessionTodos,
} from '@flexcrew/core';
import { createVmBridge } from '../vm/vmService.js';
import { setCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { BootstrappedAgent } from '@flexcrew/core/types/bootstrap.js';
import { AgentConfig } from '@flexcrew/core/types/core.js';
import { SessionMeta, SessionSearchHit } from '@flexcrew/core/types/session.js';
import { emptyBranchStore, type BranchStore } from '@flexcrew/core/services/session/conversationBranches.js';
import type { DesktopAgentState } from '../../shared/types.js';
import { inferRoleFromMode } from '@flexcrew/core/agent/roles.js';
import { normalizeAgentMode } from '@flexcrew/core/utils/agentModes.js';
import {
  defaultSessionName,
  freshSessionName,
  isChatSessionName,
  isCodeSessionName,
  isDesignSessionName,
  isDiagramSessionName,
  isDatahubSessionName,
  sessionModeForName,
} from '@flexcrew/core/utils/sessionNames.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import {
  ensureDesktopGlobalDataMigrated,
  listGlobalCoworkProjects,
  getGlobalLastCoworkProjectId,
} from '../desktopGlobalStore.js';
import * as path from 'path';

export type InitAgentOverrides = Partial<
  Pick<AgentConfig, 'coworkProjectId' | 'appendSystemPrompt' | 'connectedDirs'>
>;

export interface DesktopSessionState {
  boot: BootstrappedAgent | null;
  config: AgentConfig | null;
  store: SessionStorageProvider | null;
  /** Edited-message versions of the open chat (see conversationBranches). Kept here so state projection stays synchronous. */
  branches: BranchStore;
  lastSessions: Partial<Record<AgentMode, string>>;
  readonly initializing: boolean;
}

interface SessionDependencies {
  readState(): DesktopAgentState;
  pushState(): void;
  isProcessing(): boolean;
  isLocalToolTurn(): boolean;
  isSideTurnActive(): boolean;
  clearSideChat(): void;
  isReloadingSettings(): boolean;
  setIdle(): void;
  interruptAgent(): void;
  resetInteractions(projectRoot: string): void;
  resetScheduleView(): void;
  startSchedules(): void;
  stopSchedules(): void;
  selectCoworkProject(id: string): Promise<DesktopAgentState>;
  /** "Last chat per mode", shared by every host so a new host remembers what the others opened. */
  lastSessions?: Partial<Record<AgentMode, string>>;
  /**
   * Lets the host registry answer a request to show another chat: by bringing back that chat's
   * own live host, or by loading it into a new host while this one keeps working. Returns
   * undefined when this host should load the chat itself, as it always did.
   */
  routeInit?(
    self: DesktopSessionState,
    args: [projectRoot?: string, sessionName?: string, agentMode?: AgentMode, overrides?: InitAgentOverrides]
  ): Promise<DesktopAgentState> | undefined;
  /** Whether the running turn may continue in the background when another chat is opened. */
  canContinueInBackground?(): boolean;
  /** Which chats are incognito (kept in memory only; rules in core `services/session/incognito.ts`). */
  incognito?: { has(sessionName: string): boolean; add(sessionName: string): void };
  /** The incognito chat this host showed was left: the host forgets everything it kept for it. */
  leftIncognito?(sessionName: string): void;
  /** Whether the user turned Research on for this chat (core `services/research/researchMode.ts`). */
  isResearchOn?(sessionName: string): boolean;
  /**
   * This host shows a chat beside the open one. Loading it must not touch what belongs to the open
   * chat: the Side Chat, the browser pane, the schedules, the "last chat" memory.
   */
  isBeside?(): boolean;
  /** Where a Code chat opens: its own worktree (with the project it belongs to) or `fallback`. */
  resolveCodeFolder?(sessionName: string, fallback: string): { folder: string; repoRoot: string | null };
  /** The project folder a chat last worked in, when it is still there (the chat reopens in it). */
  chatFolder?(sessionName: string): string | null;
  /** Apply the chat's own model, if it has one, to the configuration built from Settings. */
  withChatModel?(config: AgentConfig): AgentConfig;
  /** A chat whose folder is on another machine: its remote settings and the local folder that holds its own data. */
  withRemote?(config: AgentConfig): { remote: NonNullable<AgentConfig['remote']>; projectRoot: string } | undefined;
}

export function createDesktopSession(deps: SessionDependencies) {
  const {
    readState,
    pushState,
    isProcessing,
    isLocalToolTurn,
    isReloadingSettings,
    setIdle,
    interruptAgent,
    resetInteractions,
    resetScheduleView,
    startSchedules,
    stopSchedules,
    selectCoworkProject,
  } = deps;
  let initializations = 0;
  const state: DesktopSessionState = {
    boot: null,
    config: null,
    store: null,
    branches: emptyBranchStore(),
    lastSessions: deps.lastSessions ?? {},
    get initializing() {
      return initializations > 0;
    },
  };
  const sessionStoreRoot = getDesktopAppRoot;

  function installSettingsCredentials(): void {
    setLocalAgentRunner(runLocalAgent);
    // The desktop never reads .env files: a model that cannot start is fixed in Settings.
    setModelSetupHint(() => 'Open Settings → Models & providers to add or fix the key for this provider.');
    setFlexCrewSettingsResolver((key) => desktopSettings.runtimeValue(key));
    desktopSettings.installMcpCredentials();
    // Read on each lookup so a key saved in Settings applies without restarting.
    setMarketDataConfigResolver(() => desktopSettings.marketDataConfig());
    setProviderCredentialResolver((provider) => {
      const id = provider === 'google_genai' ? 'google' : provider;
      if (!providerCatalog.some((p) => p.id === id))
        throw new Error('Configure this provider in Settings before using it.');
      const value = desktopSettings.resolve(id as ProviderId);
      // Allows the workspace to open before setup. sendMessage blocks unconfigured turns.
      return {
        ...value,
        configured: !!value.apiKey || id === 'ollama' || id === 'compatible',
        apiKey: value.apiKey || 'flexcrew-not-configured',
      };
    });
  }

  function resolveWorkspaceRoot(mode: AgentMode): string {
    if (mode === 'cowork') {
      return getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
    }
    if (mode === 'build') {
      return getCodeWorkspaceFolder() ?? getDesktopAppRoot();
    }
    if (mode === 'design') {
      return getDesignWorkspaceFolder() ?? getDesktopAppRoot();
    }
    if (mode === 'diagram') {
      return getDiagramWorkspaceFolder() ?? getDesktopAppRoot();
    }
    return getDesktopAppRoot();
  }

  function rememberLastSession(mode: AgentMode, name: string): void {
    if (mode === 'finance' && name.startsWith('finance-')) {
      state.lastSessions.finance = name;
      return;
    }
    if (sessionModeForName(name) === 'cowork') {
      state.lastSessions.cowork = name;
      return;
    }
    if (mode === 'design' && isDesignSessionName(name)) {
      state.lastSessions.design = name;
      return;
    }
    if (mode === 'diagram' && isDiagramSessionName(name)) {
      state.lastSessions.diagram = name;
      return;
    }
    if (mode === 'datahub' && isDatahubSessionName(name)) {
      state.lastSessions.datahub = name;
      return;
    }
    if (mode === 'chat' && isChatSessionName(name)) {
      state.lastSessions.chat = name;
      return;
    }
    if (mode === 'build' && isCodeSessionName(name)) {
      state.lastSessions.build = name;
    }
  }

  function resolveCoworkRoot(): string {
    return getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
  }

  async function shutdownBoot(): Promise<void> {
    if (state.config?.sessionName) clearFinanceWorkspace(state.config.sessionName);
    if (!deps.isBeside?.()) {
      dataHubBrowser.hide();
      stopSchedules();
    }
    if (state.boot) {
      const previous = state.boot;
      state.boot = null;
      await previous.mcpHost.shutdown();
    }
  }

  /**
   * Release this host's agent (its connectors) without touching anything shared. Used for a chat
   * that finished in the background; the open chat is shut down by `shutdownBoot` instead.
   */
  async function disposeBoot(): Promise<void> {
    const previous = state.boot;
    state.boot = null;
    await previous?.mcpHost.shutdown();
  }

  async function initAgent(
    projectRoot?: string,
    sessionName?: string,
    agentMode?: AgentMode,
    overrides?: InitAgentOverrides
  ): Promise<DesktopAgentState> {
    if (isReloadingSettings()) throw new Error('Wait for the settings update to finish.');
    if (deps.isSideTurnActive()) throw new Error('Stop Side Chat before switching conversations.');
    // Opening another chat parks a working CLI chat like any other (routeInit). Only changing the
    // working chat itself in place (its folder or mode) must wait for its CLI turn.
    const routed = deps.routeInit?.(state, [projectRoot, sessionName, agentMode, overrides]);
    if (routed) return routed;
    if (isLocalToolTurn())
      throw new Error(
        'Wait for the current CLI turn to finish before changing this chat’s folder or mode.'
      );
    if (!deps.isBeside?.()) deps.clearSideChat();
    initializations++;
    try {
      return await initializeAgent(projectRoot, sessionName, agentMode, overrides);
    } finally {
      initializations--;
    }
  }

  async function initializeAgent(
    projectRoot?: string,
    sessionName?: string,
    agentMode?: AgentMode,
    overrides?: InitAgentOverrides
  ): Promise<DesktopAgentState> {
    // An incognito chat ends when another chat (or another kind of chat) is shown: its turn is
    // stopped, never left running unseen, and the host forgets it once the new chat is up.
    const left = state.config;
    const leavingIncognito = !!left?.incognito && (sessionName
      ? sessionName !== left.sessionName
      : (agentMode ?? left.agentMode) !== left.agentMode);
    if (leavingIncognito && isProcessing()) interruptAgent();
    // Its conversation lives only in the project's shared checkpoint store (in memory): drop it there too.
    if (leavingIncognito && left?.sessionName) await state.boot?.agent.checkpointer.deleteThread(left.sessionName).catch(() => undefined);
    await shutdownBoot();

    setVmBridge(createVmBridge());
    setDesktopControlBridge(desktopControlService);

    setDesktopBridge({
      openUrl: async (url) => openExternalSafe(url),
      copyToClipboard: async (text) => {
        clipboard.writeText(text);
        return true;
      },
      notify: async (title, body) => {
        if (!Notification.isSupported()) return false;
        new Notification({ title, body }).show();
        return true;
      },
    });

    const prevConfig = state.config;
    const mode = normalizeAgentMode(
      agentMode ?? prevConfig?.agentMode ?? desktopSettings.store.read().preferences.defaultMode
    );
    const workspaceRoot = projectRoot ? path.resolve(projectRoot) : resolveWorkspaceRoot(mode);

    installSettingsCredentials();
    state.config = desktopSettings.agentConfig(workspaceRoot);
    state.config.sessionStoreRoot = sessionStoreRoot();
    const preservedSession =
      !sessionName && prevConfig?.agentMode === mode && prevConfig.sessionName
        ? prevConfig.sessionName
        : !sessionName
          ? (state.lastSessions[mode]
              ?? (mode === 'diagram' ? (DiagramStore.latestSessionName(sessionStoreRoot()) ?? undefined) : undefined))
          : undefined;
    state.config.sessionName = sessionName || preservedSession || defaultSessionName(mode);
    if (deps.incognito?.has(state.config.sessionName)) {
      // Nothing of it is saved, and it has no memory (core `hasAgentMemory`).
      state.config.persistHistory = false;
      state.config.incognito = true;
    }
    state.config.research = deps.isResearchOn?.(state.config.sessionName) === true;
    // A chat with its own model (a race candidate) boots with it instead of the default.
    // (Only the model fields change; the object is updated in place so later code sees one config.)
    Object.assign(state.config, deps.withChatModel?.(state.config) ?? {});
    const remoteChat = deps.withRemote?.(state.config);
    state.config.remote = remoteChat?.remote;
    if (remoteChat) state.config.projectRoot = remoteChat.projectRoot;
    state.config.agentMode = mode;
    state.config.role = inferRoleFromMode(state.config.agentMode ?? 'build');
    if (state.config.agentMode === 'cowork' && !state.config.permissionMode) {
      state.config.permissionMode = getCoworkPermissionMode();
    }

    if (overrides) {
      if (overrides.coworkProjectId !== undefined)
        state.config.coworkProjectId = overrides.coworkProjectId;
      if (overrides.appendSystemPrompt !== undefined) {
        state.config.appendSystemPrompt = overrides.appendSystemPrompt;
      }
      if (overrides.connectedDirs !== undefined)
        state.config.connectedDirs = overrides.connectedDirs;
    }

    // An incognito chat is never the chat to reopen later.
    if (state.config.sessionName && !deps.isBeside?.() && !state.config.incognito) {
      rememberLastSession(state.config.agentMode ?? 'build', state.config.sessionName);
    }

    // The one-agent fallback context belongs to the open chat; a chat beside it or in a window binds its canvas per tool call.
    if (!deps.isBeside?.()) {
      DesignCanvasStore.setContext(sessionStoreRoot(), state.config.sessionName || 'default');
      DiagramStore.setContext(sessionStoreRoot(), state.config.sessionName || 'default');
    }

    resetInteractions(state.config.projectRoot);
    state.store = getStorageProvider(sessionStoreRoot()).sessions;

    ensureDesktopGlobalDataMigrated();
    state.branches = emptyBranchStore();
    state.boot = await bootstrapAgent(state.config, { backgroundMcp: true });
    // The chat's own scope: its todos, usage, budget gate and the shared provider limiter.
    state.boot.agent.scope = sessionRuntimes().for(state.config.sessionName).scope;
    // Versions saved with this chat; a read failure just means the chat opens without them.
    state.branches = await state.boot.agent.getBranchStore().catch(() => emptyBranchStore());
    if (!deps.isBeside?.()) startSchedules();
    setIdle();
    if (leavingIncognito && left?.sessionName) deps.leftIncognito?.(left.sessionName);
    pushState();
    return readState();
  }

  async function listSessions(): Promise<SessionMeta[]> {
    if (!state.store) {
      state.store = getStorageProvider(sessionStoreRoot()).sessions;
    }
    return state.store.list();
  }

  function sessionStore() {
    if (!state.store) {
      state.store = getStorageProvider(sessionStoreRoot()).sessions;
    }
    return state.store;
  }

  /** Saved messages of a chat, or an empty list when it has none. */
  async function loadSessionMessages(name: string) {
    return (await sessionStore().load(name)) ?? [];
  }

  /** Sets or clears a chat's display title. Works for new chats too (an empty session is created). */
  async function renameSession(name: string, title: string | null): Promise<boolean> {
    const store = sessionStore();
    if (!store.setTitle) return false;
    return (await store.setTitle(name, title)) === true;
  }

  /** Pins or unpins a saved chat. Only the flag changes. */
  async function setSessionPinned(name: string, pinned: boolean): Promise<boolean> {
    const store = sessionStore();
    return store.setPinned ? (await store.setPinned(name, pinned)) === true : false;
  }

  /** Archives or restores a saved chat (hidden from the main list, never deleted). */
  async function setSessionArchived(name: string, archived: boolean): Promise<boolean> {
    const store = sessionStore();
    return store.setArchived ? (await store.setArchived(name, archived)) === true : false;
  }

  /** Finds chats whose messages contain `query`. Backends without search return no hits. */
  async function searchSessions(query: string): Promise<SessionSearchHit[]> {
    const store = sessionStore();
    return store.searchContent ? await store.searchContent(query) : [];
  }

  /**
   * Permanently deletes a chat: its messages, title and flags, plus its rewind checkpoints.
   * Refuses while the agent is working in that chat. The caller is responsible for moving the UI
   * off a deleted active chat (the renderer opens a fresh one).
   */
  async function deleteSession(name: string): Promise<boolean> {
    const active = state.config?.sessionName === name;
    if (active && isProcessing()) throw new Error('Stop the current agent turn before deleting this chat.');
    const removed = await sessionStore().delete(name);
    if (!removed) return false;
    // Checkpoints hold copies of the conversation, so they must go with it. Best effort: the chat is
    // already gone from history even if the checkpoint file cannot be rewritten.
    try { await state.boot?.agent.checkpointer.deleteThread(name); } catch { /* ignore */ }
    releaseChat(name);
    return true;
  }

  /**
   * Everything this module keeps for a chat outside its saved messages: the "last chat" memory, its
   * Finance binding, apps, terminals, test runs and dev servers it started, its usage and browser
   * approvals. Used when a chat is deleted and when an incognito chat is left.
   */
  function releaseChat(name: string): void {
    for (const mode of Object.keys(state.lastSessions) as AgentMode[]) {
      if (state.lastSessions[mode] === name) delete state.lastSessions[mode];
    }
    clearFinanceWorkspace(name);
    // Apps launched for testing belong to the chat and must not outlive it.
    void closeAppControlForOwner(name);
    closeTerminalsForOwner(name);
    closeTestRunsForOwner(name);
    closeDevServersForOwner(name);
    sessionRuntimes().forget(name);
    // What the user approved for the agent's browser use goes with the chat.
    getBrowserAccessPolicy().forget(name);
  }

  /**
   * Shows another version of an edited message (and the conversation that followed it).
   * Refused while the agent is working, so history never changes under a running turn.
   */
  let switchingVersion = false;
  async function switchMessageVersion(forkId: string, index: number): Promise<boolean> {
    if (!state.boot) return false;
    if (isProcessing() || isReloadingSettings()) throw new Error('Wait for the current turn to finish before switching versions.');
    // A switch rewrites history in several steps; a second one must not start from the old messages.
    if (switchingVersion) throw new Error('Still switching versions. Try again in a moment.');
    switchingVersion = true;
    try {
      state.branches = await state.boot.agent.switchMessageVersion(forkId, index);
      pushState();
      return true;
    } finally {
      switchingVersion = false;
    }
  }

  async function switchSession(name: string): Promise<DesktopAgentState> {
    const projectId = projectIdFromCoworkSession(name);
    if (projectId && listGlobalCoworkProjects().some((p) => p.id === projectId)) {
      return selectCoworkProject(projectId);
    }
    const mode = sessionModeForName(name);
    // A chat reopens in the project it worked in, which becomes the folder of its mode. Cowork is
    // left alone: its folders need the user's permission and can be several.
    const remembered = deps.chatFolder?.(name);
    if (remembered) {
      if (mode === 'build') setCodeWorkspaceFolder(remembered);
      else if (mode === 'design') setDesignWorkspaceFolder(remembered);
      else if (mode === 'diagram') setDiagramWorkspaceFolder(remembered);
    }
    let workspace = resolveWorkspaceRoot(mode);
    if (mode === 'build') {
      // A chat that works in its own worktree opens there, and its project becomes the Code folder.
      const linked = deps.resolveCodeFolder?.(name, workspace);
      if (linked?.repoRoot) {
        setCodeWorkspaceFolder(linked.repoRoot);
        workspace = linked.folder;
      }
    }
    const fresh = desktopSettings.agentConfig(workspace);
    return initAgent(workspace, name, mode, {
      coworkProjectId: undefined,
      appendSystemPrompt: fresh.appendSystemPrompt,
      connectedDirs: [],
    });
  }

  /**
   * Load a Code chat into this host to show it beside the open chat. Like `switchSession` for a
   * Code chat, except that nothing process-wide changes: the Code folder stays what it is (a chat
   * in its own worktree opens there), and the returned state is not used (the caller reads this
   * host's own).
   */
  async function loadBesideChat(name: string): Promise<void> {
    const mode = sessionModeForName(name);
    if (mode === 'cowork') return loadBesideCoworkChat(name);
    if (mode !== 'build') throw new Error('Only Code and Cowork chats can be used beside another chat.');
    const workspace = resolveWorkspaceRoot('build');
    const linked = deps.resolveCodeFolder?.(name, workspace);
    const folder = linked?.repoRoot ? linked.folder : workspace;
    await initAgent(folder, name, 'build', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(folder).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  /**
   * Load a Cowork chat into this host to show it beside the open chat or in a window. Like
   * `switchSession` for a Cowork chat, except that nothing process-wide changes: the selected Cowork
   * project, the last project and the Cowork folder stay what they are, and a project folder the
   * user never allowed is refused instead of asked about (a second host cannot show that question).
   */
  async function loadBesideCoworkChat(name: string): Promise<void> {
    const projectId = projectIdFromCoworkSession(name);
    const project = projectId ? listGlobalCoworkProjects().find(candidate => candidate.id === projectId) : undefined;
    const workDir = project?.workDir ? path.resolve(project.workDir) : null;
    if (workDir && !isCoworkFolderGranted(workDir)) throw new Error('This Cowork project works in a folder you have not allowed yet. Open the chat in the app first and allow its folder.');
    const workspace = workDir ?? resolveWorkspaceRoot('cowork');
    const base = desktopSettings.agentConfig(workspace).appendSystemPrompt;
    const projectPrompt = project ? buildCoworkProjectSystemPrompt(workspace, project) : undefined;
    await initAgent(workspace, name, 'cowork', {
      coworkProjectId: project?.id,
      appendSystemPrompt: [base, projectPrompt].filter(Boolean).join('\n\n') || undefined,
      connectedDirs: [],
    });
  }

  async function createSession(
    modeOverride?: AgentMode,
    name?: string,
    options: { keepWorkspace?: boolean; incognito?: boolean } = {}
  ): Promise<DesktopAgentState> {
    if (!state.config || !state.boot) throw new Error('Agent not initialized');
    if (deps.isSideTurnActive())
      throw new Error('Stop Side Chat before starting a new conversation.');

    // A turn that can go on in the background is left running; any other is stopped, as before.
    if (isProcessing() && !deps.canContinueInBackground?.()) {
      interruptAgent();
    }

    resetScheduleView();
    clearSessionTodos();

    const mode = normalizeAgentMode(modeOverride ?? state.config.agentMode ?? 'cowork');

    // A handoff (e.g. design -> code) opens a new chat in the folder that was just chosen.
    if (!options.keepWorkspace) {
      if (mode === 'cowork') {
        clearCoworkWorkspace();
      } else if (mode === 'build') {
        clearCodeWorkspace();
      }
    }

    if (options.incognito && (!deps.incognito || !canStartIncognito(mode))) throw new Error('This kind of chat cannot be incognito.');
    const session = name ?? freshSessionName(mode);
    if (options.incognito) deps.incognito!.add(session);
    const workspace = resolveWorkspaceRoot(mode);
    const fresh = desktopSettings.agentConfig(workspace);

    return initAgent(workspace, session, mode, {
      coworkProjectId: undefined,
      appendSystemPrompt: fresh.appendSystemPrompt ?? '',
      connectedDirs: [],
    });
  }

  async function setAgentMode(mode: AgentMode): Promise<DesktopAgentState> {
    mode = normalizeAgentMode(mode);
    if (mode === 'finance') {
      if (isProcessing()) throw new Error('Stop the current agent turn before opening Finance.');
      const latest = getFinanceStore().list()[0];
      return initAgent(
        getDesktopAppRoot(),
        state.lastSessions.finance ??
          (latest ? `finance-${latest.id}` : defaultSessionName('finance')),
        'finance',
        { coworkProjectId: undefined, appendSystemPrompt: '', connectedDirs: [] }
      );
    }
    if (mode === 'cowork') {
      const coworkRoot = resolveCoworkRoot();
      const lastProject = state.config?.coworkProjectId ?? getGlobalLastCoworkProjectId();
      if (lastProject && listGlobalCoworkProjects().some((p) => p.id === lastProject)) {
        return selectCoworkProject(lastProject);
      }

      const session =
        state.lastSessions.cowork && sessionModeForName(state.lastSessions.cowork) === 'cowork'
          ? state.lastSessions.cowork
          : state.config?.sessionName && isCoworkSessionName(state.config.sessionName)
            ? state.config.sessionName
            : defaultSessionName('cowork');

      return initAgent(coworkRoot, session, 'cowork', {
        coworkProjectId: undefined,
        connectedDirs: getCoworkConnectedDirs(),
      });
    }

    if (mode === 'chat') {
      const session =
        state.lastSessions.chat && isChatSessionName(state.lastSessions.chat)
          ? state.lastSessions.chat
          : state.config?.sessionName && isChatSessionName(state.config.sessionName)
            ? state.config.sessionName
            : defaultSessionName('chat');

      return initAgent(getDesktopAppRoot(), session, 'chat', {
        coworkProjectId: undefined,
        appendSystemPrompt: desktopSettings.agentConfig(getDesktopAppRoot()).appendSystemPrompt,
        connectedDirs: [],
      });
    }

    if (mode === 'design') {
      const workspace = resolveWorkspaceRoot('design');
      const session =
        state.lastSessions.design && isDesignSessionName(state.lastSessions.design)
          ? state.lastSessions.design
          : state.config?.sessionName && isDesignSessionName(state.config.sessionName)
            ? state.config.sessionName
            : defaultSessionName('design');

      return initAgent(workspace, session, 'design', {
        coworkProjectId: undefined,
        appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
        connectedDirs: [],
      });
    }

    if (mode === 'diagram') {
      const workspace = resolveWorkspaceRoot('diagram');
      const session =
        state.lastSessions.diagram && isDiagramSessionName(state.lastSessions.diagram)
          ? state.lastSessions.diagram
          : state.config?.sessionName && isDiagramSessionName(state.config.sessionName)
            ? state.config.sessionName
            : (DiagramStore.latestSessionName(sessionStoreRoot()) ?? defaultSessionName('diagram'));

      return initAgent(workspace, session, 'diagram', {
        coworkProjectId: undefined,
        appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
        connectedDirs: [],
      });
    }

    if (mode === 'datahub') {
      const workspace = resolveWorkspaceRoot('build');
      const session =
        state.lastSessions.datahub && isDatahubSessionName(state.lastSessions.datahub)
          ? state.lastSessions.datahub
          : state.config?.sessionName && isDatahubSessionName(state.config.sessionName)
            ? state.config.sessionName
            : defaultSessionName('datahub');

      return initAgent(workspace, session, 'datahub', {
        coworkProjectId: undefined,
        appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
        connectedDirs: [],
      });
    }

    const workspace = resolveWorkspaceRoot('build');
    const session =
      state.lastSessions.build && isCodeSessionName(state.lastSessions.build)
        ? state.lastSessions.build
        : state.config?.sessionName && isCodeSessionName(state.config.sessionName)
          ? state.config.sessionName
          : defaultSessionName('build');

    return initAgent(workspace, session, 'build', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  return Object.assign(state, {
    initAgent,
    sessionStore,
    listSessions,
    renameSession,
    setSessionPinned,
    setSessionArchived,
    searchSessions,
    deleteSession,
    releaseChat,
    switchMessageVersion,
    switchSession,
    loadBesideChat,
    createSession,
    loadSessionMessages,
    setAgentMode,
    resolveWorkspaceRoot,
    disposeBoot,
  });
}
