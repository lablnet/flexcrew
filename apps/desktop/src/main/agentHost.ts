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
import { onSessionRuntimeChange, raiseReachedLimit, sessionRuntimes } from './agentHost/sessionRuntimes.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { pickDirectoryWithParent } from './dialogUtils.js';
import { voicePresenceBus } from './voice/presenceBus.js';
import { getPrimaryWindow } from './windowRegistry.js';
import { TURN_ALREADY_RUNNING } from '../shared/turnErrors.js';

/** Whether a turn, side chat, scheduled run or settings reload is in progress. */
export function isHostBusy(): boolean {
  return turns.processing || turns.sideTurnActive || schedules.hasActiveRuns || settingsReloading;
}

export function assertSettingsIdle(): void {
  if (turns.processing || schedules.hasActiveRuns || settingsReloading) throw new Error('Wait for the current task or settings update to finish before changing settings.');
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
  const effective = applyRolePolicy(agentSession.boot.agent.role, { ...agentSession.config, ...options, model, contextWindow });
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

const agentSession = createDesktopSession({
  readState, pushState,
  isProcessing: () => turns.processing,
  isLocalToolTurn: () => turns.localToolTurn,
  isSideTurnActive: () => turns.sideTurnActive,
  clearSideChat: () => sideChat.clear(),
  isReloadingSettings: () => settingsReloading,
  setIdle: () => turns.setIdle(),
  interruptAgent: () => turns.interruptAgent(),
  resetInteractions: root => turns.resetInteractions(root),
  resetScheduleView: () => schedules.resetView(),
  startSchedules: () => schedules.start(),
  stopSchedules: () => schedules.stop(),
  selectCoworkProject: id => workspaces.selectCoworkProject(id),
});
const { initAgent, setAgentMode } = agentSession;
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
const turns = createDesktopTurns({
  session: agentSession, emit, pushState, hasWorkspaceFolder: mode => workspaces.hasWorkspaceFolder(mode),
  isReloadingSettings: () => settingsReloading,
  trackTurn: work => externalTurns.track(work),
});
const { sendMessage, sendUserMessage, editMessage, requestCoworkFolderPermission } = turns;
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
  listFolderFiles, readWorkspaceFile, openEditableFile, saveEditableFile,
} = workspaces;
const schedules = createDesktopSchedules({
  session: agentSession, initAgent, setAgentMode, setCodeWorkspace, setCoworkWorkspace, sendMessage,
  pickWorkspace: title => pickDirectoryWithParent(getWindow(), title),
  readState, pushState, emit, isProcessing: () => turns.processing || settingsReloading,
});

export const { listSessions, renameSession, setSessionPinned, setSessionArchived, searchSessions, deleteSession, switchSession, createSession, loadSessionMessages, switchMessageVersion } = agentSession;
export { initAgent, setAgentMode, sendMessage, sendUserMessage, editMessage };
export const { interruptAgent, resolveQA, cancelQA } = turns;
export function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
  turns.resolveApproval(id, choice);
  voicePresenceBus.clearPendingApproval(id);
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

function emit(channel: string, payload: unknown): void {
  voicePresenceBus.onAgentEvent(channel, payload);
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function pushState(): void {
  const state = getCurrentState();
  if (state) emit('agent:state', state);
}

// A chat's usage, spending pause or wait for the provider changed: show it for the open chat.
let shownProviderWait = false;
onSessionRuntimeChange(sessionName => {
  if (agentSession.config?.sessionName !== sessionName) return;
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

/** Apply a mode to the open chat: the host's config, the running agent's config, and the saved choice. */
function applyPermissionMode(mode: PermissionMode): void {
  if (!agentSession.config || !agentSession.boot) return;
  agentSession.config.permissionMode = mode;
  // Core reads the mode from the agent's own config when it decides an approval.
  agentSession.boot.agent.config.permissionMode = mode;
  setCoworkPermissionMode(mode);
  pushState();
}

export async function setPermissionMode(mode: PermissionMode): Promise<DesktopAgentState> {
  if (!agentSession.config || !agentSession.boot) throw new Error('Agent not initialized');
  applyPermissionMode(normalizePermissionMode(mode));
  return readState();
}

// An approved plan ends Plan mode from inside core; follow it for the chat that is open.
onPermissionModeChange(({ sessionName, mode }) => {
  if (agentSession.config?.sessionName === sessionName) applyPermissionMode(mode);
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

export function getCurrentState(): DesktopAgentState | null {
  if (!agentSession.boot || !agentSession.config) return null;
  return {
    ...projectAgentState(agentSession.boot.agent, agentSession.config, sessionStoreRoot(), schedules.viewingScheduleRun, agentSession.branches),
    processing: turns.processing,
    sideChatGeneration: sideChat.generation,
  };
}
