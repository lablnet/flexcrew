import { createDesktopModelCallbacks } from './agentStreamCallbacks.js';
import { applyRolePolicy } from '@flexcrew/core/agent/roles.js';
import { bindFinanceWorkspace, clearFinanceWorkspace } from '@flexcrew/core/services/finance/context.js';
import { desktopSettings } from './settings/settingsService.js';
import { setProviderCredentialResolver } from '@flexcrew/core/llm/credentials.js';
import { providerCatalog, type ProviderId } from '@flexcrew/core/services/settings/types.js';
import { setFlexCrewSettingsResolver } from '@flexcrew/core/config/env.js';

function installSettingsCredentials(): void {
  setFlexCrewSettingsResolver(key => desktopSettings.runtimeValue(key));
  desktopSettings.installMcpCredentials();
  setProviderCredentialResolver(provider => {
    const id = provider === 'google_genai' ? 'google' : provider;
    if (!providerCatalog.some(p => p.id === id)) throw new Error('Configure this provider in Settings before using it.');
    const value = desktopSettings.resolve(id as ProviderId);
    // Allows the workspace to open before setup. sendMessage blocks unconfigured turns.
    return { ...value, configured: !!value.apiKey || id === 'ollama' || id === 'compatible', apiKey: value.apiKey || 'flexcrew-not-configured' };
  });
}

export function assertSettingsIdle(): void {
  if (processing || activeScheduleRuns.size || settingsReloading) throw new Error('Wait for the current task or settings update to finish before changing settings.');
}

export function prepareProviderSettings(): (() => void) | undefined {
  assertSettingsIdle();
  if (!boot || !config) return;
  const { model, contextWindow, agentMode: _defaultMode, ...options } = desktopSettings.agentConfig(config.projectRoot);
  // A private chat stays private: enabling history must not save earlier private turns retroactively.
  if (!config.persistHistory) options.persistHistory = false;
  const effective = applyRolePolicy(boot.agent.role, { ...config, ...options, model, contextWindow });
  if (config.coworkProjectId) effective.appendSystemPrompt = config.appendSystemPrompt;
  const activate = boot.agent.prepareModelUpdate(effective);
  return () => { activate(); config = effective; };
}

export function publishSettingsState(): void { pushState(); }

export function getIntegrationRuntime() {
  return boot;
}

export async function reloadSettingsIntegrations(): Promise<void> {
  assertSettingsIdle();
  if (!boot) return;
  settingsReloading = true;
  try {
    boot.pluginHost.manager.setExtraDirs(desktopSettings.store.read().pluginDirs);
    await boot.pluginHost.reload(boot.agent);
    await boot.mcpHost.reload(boot.agent);
    pushState();
  } finally { settingsReloading = false; }
}
import { getFinanceStore } from '@flexcrew/core/services/finance/store.js';
import { dataHubBrowser } from './browser/datahubBrowser.js';
import { BrowserWindow, shell, clipboard, Notification } from 'electron';
import { setDesktopBridge } from '@flexcrew/core/services/bridge/desktopBridge.js';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import { getAllSubagentEntries } from '@flexcrew/core/services/agent/subagentRegistry.js';
import { setVmBridge } from '@flexcrew/core/services/bridge/vmBridge.js';
import { createVmBridge, checkVmReadiness } from './vm/vmService.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { bootstrapAgent } from '@flexcrew/core/services/bootstrap/agentBootstrap.js';
import type { BootstrappedAgent } from '@flexcrew/core/types/bootstrap.js';
import { SessionStore } from '@flexcrew/core/services/session/sessionStore.js';
import { setApprovalProjectRoot, setGlobalApprovalHandler } from '@flexcrew/core/services/agent/approval.js';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '@flexcrew/core/services/agent/approvalChoice.js';
import type { ApprovalSessionState } from '@flexcrew/core/types/approval_session.js';
import { setQAHandler } from '@flexcrew/core/services/agent/qa.js';
import type { Question } from '@flexcrew/core/types/qa.js';
import { parseMessageContent } from '@flexcrew/client/utils/messageContent.js';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import { abortRun, createRunSignal, clearRunSignal, isRunAborted } from '@flexcrew/core/services/agent/interrupt.js';
import { AgentConfig, ApprovalType, ContextUsage } from '@flexcrew/core/types/core.js';
import { SessionMeta } from '@flexcrew/core/types/session.js';
import {
  normalizeToolName,
  normalizeToolResult,
  toolInputLabel,
  toolActionLabel,
  shouldShowFileDiff,
  shouldShowToolOutput,
} from '@flexcrew/core/utils/toolResult.js';
import type { ChatMessage, DesktopAgentState, DeliverableFile, SlashCommandInfo } from '../shared/types.js';
import type { MessageAttachment, StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import { stageAttachment, stageAttachments } from '@flexcrew/core/services/attachment/attachmentStore.js';
import { ingestAttachmentsForAgent } from '@flexcrew/core/services/attachment/ingestAttachments.js';
import { buildCommandContext } from './commandBridge.js';
import {
  listWorkspaceFiles,
  listFolderContents,
  coworkSessionName,
  isCoworkSessionName,
  projectIdFromCoworkSession,
  buildCoworkProjectSystemPrompt,
} from '@flexcrew/core/services/cowork/coworkProjectStore.js';
import {
  getCoworkPermissionMode,
  setCoworkPermissionMode,
} from '@flexcrew/core/services/cowork/coworkPrefsStore.js';
import { updateScheduleRun } from '@flexcrew/core/services/schedule/scheduleStore.js';
import {
  listScheduleRuns,
  appendScheduleRun,
  updateScheduleRunRecord,
  findScheduleRun,
} from '@flexcrew/core/services/schedule/scheduleRunStore.js';
import type { ScheduleRun } from '@flexcrew/core/types/schedule.js';
import { frequencyToCron } from '@flexcrew/core/utils/scheduleFrequency.js';
import type { CoworkProject, CoworkProjectSource } from '@flexcrew/core/types/cowork.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ScheduleInput } from '../shared/types/workspace.js';
import {
  getCoworkWorkspaceFolder,
  getCoworkConnectedDirs,
  clearCoworkWorkspace,
  setCoworkWorkspaceFolder,
  setCoworkWorkspaceFolders,
  isCoworkFolderGranted,
  grantCoworkFolderAccess,
} from '@flexcrew/core/services/workspace/coworkWorkspace.js';
import { inferRoleFromMode } from '@flexcrew/core/agent/roles.js';
import {
  getCodeWorkspaceFolder,
  clearCodeWorkspace,
  setCodeWorkspaceFolder,
} from '@flexcrew/core/services/workspace/codeWorkspace.js';
import {
  getDesignWorkspaceFolder,
  setDesignWorkspaceFolder,
} from '@flexcrew/core/services/workspace/designWorkspace.js';
import {
  defaultSessionName,
  freshSessionName,
  isChatSessionName,
  isCodeSessionName,
  isDesignSessionName,
  isDatahubSessionName,
  sessionModeForName,
} from '@flexcrew/core/utils/sessionNames.js';
import { DesignCanvasStore } from '@flexcrew/core/services/design/designCanvasStore.js';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import { startScheduleRunner, stopScheduleRunner } from './scheduleRunner.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { pickDirectoryWithParent } from './dialogUtils.js';
import {
  ensureDesktopGlobalDataMigrated,
  listGlobalCoworkProjects,
  saveGlobalCoworkProject,
  deleteGlobalCoworkProject,
  setGlobalLastCoworkProjectId,
  getGlobalLastCoworkProjectId,
  listGlobalSchedules,
  saveGlobalSchedule,
  deleteGlobalSchedule,
  findGlobalScheduleById,
  globalScheduleStoreRoot,
} from './desktopGlobalStore.js';
import { clearSessionTodos, getSessionTodos } from '@flexcrew/core/services/agent/taskTodoRegistry.js';
import * as fs from 'fs';
import * as path from 'path';

export type { ChatMessage, DesktopAgentState };

let boot: BootstrappedAgent | null = null;
let config: AgentConfig | null = null;
let sessionStore: SessionStore | null = null;
let processing = false;
let settingsReloading = false;
let approvalSession: ApprovalSessionState = createApprovalSessionState();
/** Last code session — restored when switching to Code tab. */
let lastCodeSessionName: string | null = null;
/** Last chat session — restored when switching to Chat tab. */
let lastChatSessionName: string | null = null;
/** Last cowork session — restored when switching to Cowork tab. */
let lastCoworkSessionName: string | null = null;
/** Last design session — restored when opening Design canvas. */
let lastDesignSessionName: string | null = null;
/** Last datahub session — restored when opening DataHub. */
let lastDatahubSessionName: string | null = null;
let lastFinanceSessionName: string | null = null;
let viewingScheduleRun: DesktopAgentState['viewingScheduleRun'] = null;
const activeScheduleRuns = new Set<string>();
/** runId → live session while a background schedule turn is in progress. */
const liveScheduleRunSessions = new Map<string, { taskId: string; sessionName: string }>();

interface SessionSnapshot {
  projectRoot: string;
  sessionName: string;
  agentMode: AgentMode;
  coworkProjectId?: string;
}

function captureSessionSnapshot(): SessionSnapshot | null {
  if (!config) return null;
  return {
    projectRoot: config.projectRoot,
    sessionName: config.sessionName || defaultSessionName(config.agentMode ?? 'cowork'),
    agentMode: config.agentMode ?? 'cowork',
    coworkProjectId: config.coworkProjectId,
  };
}

async function restoreSessionSnapshot(snapshot: SessionSnapshot): Promise<void> {
  await initAgent(snapshot.projectRoot, snapshot.sessionName, snapshot.agentMode, {
    coworkProjectId: snapshot.coworkProjectId,
    connectedDirs: [],
  });
}

async function waitForScheduleSession(sessionName: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (config?.sessionName === sessionName && boot) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (config?.sessionName !== sessionName || !boot) {
    throw new Error('Schedule run is still starting — try again in a moment');
  }
}

function sessionStoreRoot(): string {
  return getDesktopAppRoot();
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
  return getDesktopAppRoot();
}

function loadDesignDocument(): DesignDocument | null {
  if (!config?.sessionName) return null;
  try {
    return DesignCanvasStore.loadForSession(sessionStoreRoot(), config.sessionName);
  } catch {
    return null;
  }
}

function hasWorkspaceFolder(mode: AgentMode): boolean {
  if (mode === 'cowork') return !!effectiveCoworkFolders().primary;
  if (mode === 'build') return !!getCodeWorkspaceFolder();
  if (mode === 'design') return !!getDesignWorkspaceFolder();
  return true;
}

function sameDir(a: string, b: string): boolean {
  return path.resolve(a) === path.resolve(b);
}

function listHasDir(dirs: string[], target: string): boolean {
  const resolved = path.resolve(target);
  return dirs.some((d) => path.resolve(d) === resolved);
}

/** Keep persisted store aligned with the active cowork session when needed. */
function syncCoworkStoreFromConfigIfNeeded(): void {
  if (getCoworkWorkspaceFolder()) return;
  if (config?.agentMode !== 'cowork') return;
  const root = path.resolve(config.projectRoot);
  const desktopRoot = path.resolve(getDesktopAppRoot());
  if (root === desktopRoot) return;
  setCoworkWorkspaceFolders(root, config.connectedDirs ?? []);
}

function effectiveCoworkFolders(): { primary: string | null; connected: string[] } {
  syncCoworkStoreFromConfigIfNeeded();
  const primary = getCoworkWorkspaceFolder();
  const connected = getCoworkConnectedDirs().filter((d) => !primary || !sameDir(d, primary));
  return { primary, connected };
}

function rememberLastSession(mode: AgentMode, name: string): void {
  if (mode === 'finance' && name.startsWith('finance-')) { lastFinanceSessionName = name; return; }
  if (isCoworkSessionName(name)) {
    lastCoworkSessionName = name;
    return;
  }
  if (mode === 'design' && isDesignSessionName(name)) {
    lastDesignSessionName = name;
    return;
  }
  if (mode === 'datahub' && isDatahubSessionName(name)) {
    lastDatahubSessionName = name;
    return;
  }
  if (mode === 'chat' && isChatSessionName(name)) {
    lastChatSessionName = name;
    return;
  }
  if (mode === 'build' && isCodeSessionName(name)) {
    lastCodeSessionName = name;
  }
}

const DESIGN_CANVAS_TOOLS = new Set([
  'update_design_canvas',
  'read_design_canvas',
  'export_design',
  'place_reference_image',
]);

type InitAgentOverrides = Partial<
  Pick<AgentConfig, 'coworkProjectId' | 'appendSystemPrompt' | 'connectedDirs'>
>;

function mergeAppendSystemPrompt(
  base: string | undefined,
  projectPrompt: string | undefined
): string | undefined {
  const merged = [base, projectPrompt].filter(Boolean).join('\n\n');
  return merged || undefined;
}

const pendingApprovals = new Map<string, {
  type: ApprovalType;
  details: string;
  resolve: (value: [boolean, string, boolean]) => void;
}>();

const pendingQA = new Map<string, {
  resolve: (answers: Record<string, string>) => void;
}>();

function getWindow(): BrowserWindow | null {
  const wins = BrowserWindow.getAllWindows();
  return wins.find((w) => !w.isDestroyed()) ?? null;
}

function emit(channel: string, payload: unknown): void {
  const win = getWindow();
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function msgId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function appendLiveMessage(message: ChatMessage): void {
  emit('agent:append-message', message);
}

function formatAssistantContent(content: unknown): string {
  const { thoughts, text } = parseMessageContent(content);
  if (thoughts && text) {
    return `> *Thinking:* ${thoughts}\n\n${text}`;
  }
  if (thoughts) return `> *Thinking:* ${thoughts}`;
  return text;
}

function toolCallArgsForResult(
  messages: Array<{ getType(): string }>,
  toolIndex: number,
  toolCallId?: string,
  toolName?: string,
): Record<string, unknown> {
  for (let i = toolIndex - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() !== 'ai') continue;
    const calls = (m as { tool_calls?: Array<{ id?: string; name?: string; args?: unknown }> }).tool_calls;
    if (!calls?.length) continue;
    if (toolCallId) {
      const match = calls.find((c) => c.id === toolCallId);
      if (match?.args && typeof match.args === 'object' && !Array.isArray(match.args)) {
        return match.args as Record<string, unknown>;
      }
    }
    const byName = calls.find((c) => c.name === toolName);
    if (byName?.args && typeof byName.args === 'object' && !Array.isArray(byName.args)) {
      return byName.args as Record<string, unknown>;
    }
  }
  return {};
}

function toolActivityLabel(toolName: string, input: unknown): string {
  const target = toolInputLabel(input);
  const action = toolActionLabel(toolName);
  return target ? `${action} · ${target}` : action;
}

function extractScreenshotAttachments(
  sessionRoot: string,
  sessionName: string,
  rawOutput: unknown
): MessageAttachment[] {
  const attachments: MessageAttachment[] = [];
  const findDataUrls = (val: unknown): string[] => {
    const urls: string[] = [];
    if (!val) return urls;
    if (typeof val === 'string') {
      const matches = val.match(/data:image\/png;base64,[A-Za-z0-9+/=]+/g);
      if (matches) urls.push(...matches);
    } else if (Array.isArray(val)) {
      for (const item of val) urls.push(...findDataUrls(item));
    } else if (typeof val === 'object') {
      const obj = val as Record<string, unknown>;
      if (typeof obj.dataUrl === 'string' && obj.dataUrl.startsWith('data:image/png;base64,')) {
        urls.push(obj.dataUrl);
      }
      if (obj.image_url && typeof obj.image_url === 'object') {
        const u = (obj.image_url as { url?: string }).url;
        if (typeof u === 'string' && u.startsWith('data:image/png;base64,')) {
          urls.push(u);
        }
      }
      for (const k of Object.keys(obj)) {
        if (k !== 'dataUrl' && k !== 'image_url') {
          urls.push(...findDataUrls(obj[k]));
        }
      }
    }
    return urls;
  };

  const dataUrls = findDataUrls(rawOutput);
  for (let i = 0; i < dataUrls.length; i++) {
    const dataUrl = dataUrls[i];
    const base64Data = dataUrl.replace(/^data:image\/png;base64,/, '');
    try {
      const attachment = stageAttachment(sessionRoot, sessionName, {
        name: `screenshot-${Date.now()}-${i + 1}.png`,
        mimeType: 'image/png',
        kind: 'image',
        data: base64Data,
      });
      attachments.push(attachment);
    } catch {
      // Ignore attachment staging errors
    }
  }
  return attachments;
}

function messagesFromAgent(agent: AgentInstance): ChatMessage[] {
  const out: ChatMessage[] = [];
  let index = 0;
  const rawMessages = agent.context.state.messages;

  for (let msgIndex = 0; msgIndex < rawMessages.length; msgIndex++) {
    const m = rawMessages[msgIndex];
    const type = m.getType();
    if (type === 'human') {
      const attachments = (m as { additional_kwargs?: { attachments?: MessageAttachment[] } })
        .additional_kwargs?.attachments;
      out.push({
        id: `hist-${index++}`,
        role: 'user',
        content: String(m.content).trim(),
        kind: 'text',
        timestamp: new Date().toISOString(),
        attachments,
      });
    } else if (type === 'tool') {
      const toolName = normalizeToolName((m as { name?: string }).name);
      const content = normalizeToolResult(m.content);
      const toolCallId = (m as { tool_call_id?: string }).tool_call_id;
      const args = toolCallArgsForResult(rawMessages, msgIndex, toolCallId, toolName);
      const label = toolActivityLabel(toolName, args);
      if (shouldShowFileDiff(toolName, content)) {
        const parsed = parseFileChange(content);
        out.push({
          id: `hist-${index++}`,
          role: 'activity',
          content: label,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        out.push({
          id: `hist-${index++}`,
          role: 'tool',
          content,
          kind: 'diff',
          meta: parsed.filePath,
          timestamp: new Date().toISOString(),
        });
      } else if (shouldShowToolOutput(toolName, content)) {
        const rawContent = (m as { content?: unknown }).content;
        const attachments = extractScreenshotAttachments(
          sessionStoreRoot(),
          agent.config.sessionName || 'default',
          rawContent
        );
        out.push({
          id: `hist-${index++}`,
          role: 'activity',
          content: label,
          kind: 'text',
          timestamp: new Date().toISOString(),
        });
        out.push({
          id: `hist-${index++}`,
          role: 'tool',
          content,
          kind: 'output',
          meta: label,
          timestamp: new Date().toISOString(),
          attachments: attachments.length > 0 ? attachments : undefined,
        });
      }
    } else if (type === 'ai') {
      const text = formatAssistantContent(m.content).trim();
      if (text) {
        out.push({
          id: `hist-${index++}`,
          role: 'assistant',
          content: text,
          model: typeof m.additional_kwargs?.flexcrew_model === 'string' ? m.additional_kwargs.flexcrew_model : undefined,
          kind: 'markdown',
          timestamp: new Date().toISOString(),
        });
      }
    }
  }
  return out;
}

function getAgentContextUsage(agent: AgentInstance): ContextUsage {
  if (typeof agent.context.getContextUsage === 'function') {
    return { ...agent.context.getContextUsage(), contextWindowSource: agent.config.contextWindowSource };
  }
  const [used, total, percent] = agent.usage;
  return {
    used,
    total,
    remaining: Math.max(0, total - used),
    percent,
  };
}

function extractContextFiles(messages: ChatMessage[]): Array<{ name: string; path: string; type: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; path: string; type: string }> = [];

  const add = (filePath: string) => {
    const normalized = filePath.trim();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    const name = path.basename(normalized);
    const ext = path.extname(name).slice(1).toLowerCase() || 'file';
    out.push({ name, path: normalized, type: ext });
  };

  for (const msg of messages) {
    if (msg.meta) add(msg.meta);
    const matches = msg.content.match(/(?:^|\s)([\w./-]+\.\w{1,8})(?:\s|$|:)/g);
    if (matches) {
      for (const m of matches) add(m.trim());
    }
  }
  return out.slice(0, 30);
}

function listDeliverables(projectRoot: string): DeliverableFile[] {
  const dir = path.join(projectRoot, 'outputs');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => ({ name: e.name, path: path.join('outputs', e.name) }));
}

function coworkWorkspaceRoots(): string[] {
  const primary = getCoworkWorkspaceFolder();
  if (!primary) return [];
  const connected = getCoworkConnectedDirs().filter(
    (d) => d.replace(/[/\\]+$/, '') !== primary.replace(/[/\\]+$/, '')
  );
  return [primary, ...connected];
}

function mapWorkspaceFiles(root: string): DesktopAgentState['workspaceFiles'] {
  return listWorkspaceFiles(root).map((f) => ({
    name: f.name,
    path: f.path,
    type: f.type,
    isDirectory: f.isDirectory,
    rootDir: root,
  }));
}

function workspaceFilesForMode(mode: AgentMode): DesktopAgentState['workspaceFiles'] {
  if (mode === 'cowork') {
    return coworkWorkspaceRoots().flatMap((root) => mapWorkspaceFiles(root));
  }
  if (mode === 'build') {
    const folder = getCodeWorkspaceFolder();
    return folder ? mapWorkspaceFiles(folder) : [];
  }
  return [];
}

function workspaceContextFiles(mode: AgentMode): Array<{ name: string; path: string; type: string }> {
  if (mode !== 'cowork') return [];
  const out: Array<{ name: string; path: string; type: string }> = [];
  for (const root of coworkWorkspaceRoots()) {
    for (const f of listWorkspaceFiles(root, 25)) {
      const abs = path.join(root, f.path);
      out.push({
        name: f.isDirectory ? `${folderName(root)}/${f.name}` : f.name,
        path: abs,
        type: f.isDirectory ? 'folder' : f.type,
      });
    }
  }
  return out;
}

function folderName(dirPath: string): string {
  const parts = dirPath.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] ?? dirPath;
}

function mergeContextFiles(
  fromMessages: Array<{ name: string; path: string; type: string }>,
  fromWorkspace: Array<{ name: string; path: string; type: string }>
): Array<{ name: string; path: string; type: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; path: string; type: string }> = [];
  for (const item of [...fromMessages, ...fromWorkspace]) {
    const key = item.path.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out.slice(0, 50);
}

function buildAgentState(agent: AgentInstance): Omit<DesktopAgentState, 'processing'> {
  const messages = messagesFromAgent(agent);
  const workspaceDir = config!.projectRoot;
  const mode = config!.agentMode ?? 'build';
  return {
    projectRoot: workspaceDir,
    sessionName: config!.sessionName || 'default',
    model: config!.model,
    agentMode: mode,
    role: agent.role,
    messages,
    contextUsage: getAgentContextUsage(agent),
    subagents: getAllSubagentEntries(),
    vmStatus: checkVmReadiness(),
    coworkProjects: listGlobalCoworkProjects(),
    coworkProjectId: config!.coworkProjectId,
    connectedDirs: mode === 'cowork' ? getCoworkConnectedDirs() : (config!.connectedDirs ?? []),
    coworkWorkspaceFolder: getCoworkWorkspaceFolder(),
    codeWorkspaceFolder: getCodeWorkspaceFolder(),
    designWorkspaceFolder: getDesignWorkspaceFolder(),
    deliverables: listDeliverables(workspaceDir),
    schedules: listGlobalSchedules(),
    permissionMode: config!.permissionMode ?? getCoworkPermissionMode(),
    workspaceFiles: workspaceFilesForMode(mode),
    contextFiles: mergeContextFiles(extractContextFiles(messages), workspaceContextFiles(mode)),
    todos: getSessionTodos(),
    designDocument: mode === 'design' ? loadDesignDocument() : null,
    viewingScheduleRun,
  };
}

function pushState(): void {
  if (!boot || !config) return;
  emit('agent:state', {
    ...buildAgentState(boot.agent),
    processing,
  } satisfies DesktopAgentState);
}

async function shutdownBoot(): Promise<void> {
  if (config?.sessionName) clearFinanceWorkspace(config.sessionName);
  dataHubBrowser.hide();
  stopScheduleRunner();
  if (boot) {
    await boot.mcpHost.shutdown();
    boot = null;
  }
}

function findScheduleById(taskId: string): { task: ScheduledTask; storeRoot: string } | null {
  const task = findGlobalScheduleById(taskId);
  if (!task) return null;
  return { task, storeRoot: globalScheduleStoreRoot() };
}

function findScheduleRunById(runId: string): { run: ScheduleRun; storeRoot: string; task: ScheduledTask } | null {
  const storeRoot = globalScheduleStoreRoot();
  for (const task of listGlobalSchedules()) {
    const run = findScheduleRun(storeRoot, task.id, runId);
    if (run) return { run, storeRoot, task };
  }
  return null;
}

async function promptWorkspaceFolder(title: string): Promise<string | null> {
  return pickDirectoryWithParent(getWindow(), title);
}

function extractLastAssistantSummary(agent: AgentInstance): string {
  const messages = agent.context.state.messages;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() !== 'ai') continue;
    const text = formatAssistantContent(m.content).trim();
    if (text) return text.slice(0, 800);
  }
  return 'Completed with no assistant response.';
}

async function ensureScheduleWorkspace(
  task: ScheduledTask,
  options?: { promptIfMissing?: boolean }
): Promise<boolean> {
  let workDir = task.workDir
    ? path.resolve(task.workDir)
    : task.agentMode === 'build'
      ? getCodeWorkspaceFolder()
      : getCoworkWorkspaceFolder();

  if (!workDir && options?.promptIfMissing) {
    const picked = await promptWorkspaceFolder('Select folder for this scheduled task');
    if (!picked) return false;
    if (task.agentMode === 'build') {
      await setCodeWorkspace(picked);
      workDir = picked;
    } else {
      await setCoworkWorkspace(picked);
      workDir = getCoworkWorkspaceFolder();
    }
  }

  if (!workDir) return false;

  if (task.agentMode === 'build') {
    if (getCodeWorkspaceFolder() !== workDir) {
      await setCodeWorkspace(workDir);
    }
    return true;
  }

  if (getCoworkWorkspaceFolder() !== workDir) {
    await setCoworkWorkspace(workDir);
  }
  return !!getCoworkWorkspaceFolder();
}

function scheduleWorkspace(task: ScheduledTask, mode: AgentMode): string {
  return task.workDir
    ? path.resolve(task.workDir)
    : mode === 'build'
      ? getCodeWorkspaceFolder()!
      : getCoworkWorkspaceFolder()!;
}

function beginScheduleRunRecord(
  task: ScheduledTask,
  storeRoot: string,
  sessionName: string
): { runId: string; runAt: string; started: number } {
  const started = Date.now();
  const runAt = new Date().toISOString();
  const runId = `run-${Date.now()}`;

  appendScheduleRun(storeRoot, {
    id: runId,
    scheduleId: task.id,
    startedAt: runAt,
    status: 'running',
    prompt: task.prompt,
    sessionName,
  });

  updateScheduleRun(storeRoot, task.id, {
    lastRunAt: runAt,
    lastRunStatus: 'running',
    lastRunSummary: 'Running…',
  });
  emit('agent:schedule-run', { taskId: task.id, runId, name: task.name, status: 'running' });
  pushState();

  return { runId, runAt, started };
}

async function executeScheduleAgentTurn(
  task: ScheduledTask,
  storeRoot: string,
  ctx: { runId: string; runAt: string; started: number; sessionName: string },
  snapshot: SessionSnapshot | null
): Promise<void> {
  const { runId, runAt, started, sessionName } = ctx;
  const mode = task.agentMode === 'build' ? 'build' : 'cowork';
  const promptText = `[Scheduled: ${task.name}] ${task.prompt}`;
  const workspace = scheduleWorkspace(task, mode);

  try {
    if (task.permissionMode) {
      config!.permissionMode = task.permissionMode;
      setCoworkPermissionMode(task.permissionMode);
    }

    await initAgent(workspace, sessionName, mode, {
      coworkProjectId: task.coworkProjectId,
      connectedDirs: [],
    });

    emit('agent:scheduled-run', { name: task.name, taskId: task.id, runId });
    const sent = await sendMessage(promptText);
    if (!sent) {
      throw new Error('Could not start the run. Select a workspace folder and try again.');
    }

    const summary = extractLastAssistantSummary(boot!.agent);
    const durationMs = Date.now() - started;
    const finishedAt = new Date().toISOString();

    updateScheduleRun(storeRoot, task.id, {
      lastRunAt: runAt,
      lastRunStatus: 'success',
      lastRunSummary: summary,
      lastRunDurationMs: durationMs,
    });
    updateScheduleRunRecord(storeRoot, task.id, runId, {
      status: 'success',
      output: summary,
      finishedAt,
      durationMs,
      sessionName: config!.sessionName,
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    const durationMs = Date.now() - started;
    updateScheduleRun(storeRoot, task.id, {
      lastRunAt: runAt,
      lastRunStatus: 'error',
      lastRunSummary: message.slice(0, 500),
      lastRunDurationMs: durationMs,
    });
    updateScheduleRunRecord(storeRoot, task.id, runId, {
      status: 'error',
      error: message.slice(0, 500),
      finishedAt: new Date().toISOString(),
      durationMs,
      sessionName: config?.sessionName,
    });
    emit('agent:error', { message });
    throw e;
  } finally {
    liveScheduleRunSessions.delete(runId);
    if (snapshot && viewingScheduleRun?.runId !== runId) {
      try {
        await restoreSessionSnapshot(snapshot);
      } catch {
        // Best-effort restore after background schedule run.
      }
    }
    emit('agent:schedule-run-end', { taskId: task.id, runId });
    pushState();
  }
}

async function executeScheduledTask(
  task: ScheduledTask,
  storeRoot: string,
  options?: { manual?: boolean }
): Promise<void> {
  if (!boot || !config) {
    if (options?.manual) throw new Error('Agent not initialized');
    return;
  }

  if (processing || activeScheduleRuns.has(task.id)) {
    const skippedAt = new Date().toISOString();
    updateScheduleRun(storeRoot, task.id, {
      lastRunAt: skippedAt,
      lastRunStatus: 'skipped',
      lastRunSummary: 'Agent is busy with another task.',
    });
    if (options?.manual) throw new Error('Agent is busy — wait for the current task to finish');
    pushState();
    return;
  }

  const ready = await ensureScheduleWorkspace(task, { promptIfMissing: options?.manual });
  if (!ready) {
    const skippedAt = new Date().toISOString();
    updateScheduleRun(storeRoot, task.id, {
      lastRunAt: skippedAt,
      lastRunStatus: 'skipped',
      lastRunSummary: 'No workspace folder selected for this schedule.',
    });
    if (options?.manual) throw new Error('A workspace folder is required to run this schedule');
    pushState();
    return;
  }

  const sessionName = `sched-${task.id.slice(0, 24)}-${Date.now()}`;
  const snapshot = captureSessionSnapshot();
  activeScheduleRuns.add(task.id);

  const ctx = beginScheduleRunRecord(task, storeRoot, sessionName);
  liveScheduleRunSessions.set(ctx.runId, { taskId: task.id, sessionName });

  try {
    await executeScheduleAgentTurn(task, storeRoot, { ...ctx, sessionName }, snapshot);
  } catch {
    // Cron runs record errors in history; no rethrow.
  } finally {
    activeScheduleRuns.delete(task.id);
  }
}

async function runScheduledTask(task: ScheduledTask): Promise<void> {
  await executeScheduledTask(task, globalScheduleStoreRoot());
}

export async function runScheduleById(taskId: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');

  const found = findScheduleById(taskId);
  if (!found) throw new Error('Schedule not found');

  if (activeScheduleRuns.has(taskId)) {
    throw new Error('This schedule is already running');
  }

  if (processing) {
    throw new Error('Agent is busy — wait for the current task to finish');
  }

  const ready = await ensureScheduleWorkspace(found.task, { promptIfMissing: true });
  if (!ready) {
    throw new Error('A workspace folder is required to run this schedule');
  }

  const sessionName = `sched-${found.task.id.slice(0, 24)}-${Date.now()}`;
  const snapshot = captureSessionSnapshot();
  activeScheduleRuns.add(taskId);

  const ctx = beginScheduleRunRecord(found.task, found.storeRoot, sessionName);
  liveScheduleRunSessions.set(ctx.runId, { taskId: found.task.id, sessionName });

  void executeScheduleAgentTurn(
    found.task,
    found.storeRoot,
    { ...ctx, sessionName },
    snapshot
  )
    .catch(() => {
      // Errors are persisted on the run record and emitted via agent:error.
    })
    .finally(() => {
      activeScheduleRuns.delete(taskId);
    });

  return { ...buildAgentState(boot.agent), processing };
}

export function getScheduleRuns(scheduleId: string): ScheduleRun[] {
  const found = findScheduleById(scheduleId);
  if (!found) return [];
  return listScheduleRuns(found.storeRoot, scheduleId);
}

function scheduleRunWorkspace(task: ScheduledTask, sessionName?: string): string {
  const mode = task.agentMode === 'build' ? 'build' : 'cowork';
  if (sessionName) {
    return task.workDir
      ? path.resolve(task.workDir)
      : mode === 'build'
        ? getCodeWorkspaceFolder() ?? getDesktopAppRoot()
        : getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
  }
  return task.workDir ? path.resolve(task.workDir) : getDesktopAppRoot();
}

export async function viewScheduleRunById(runId: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');

  const found = findScheduleRunById(runId);
  if (!found) throw new Error('Schedule run not found');

  viewingScheduleRun = {
    runId: found.run.id,
    scheduleId: found.task.id,
    scheduleName: found.task.name,
    startedAt: found.run.startedAt,
  };

  const mode = found.task.agentMode === 'build' ? 'build' : 'cowork';
  const live = liveScheduleRunSessions.get(runId);
  const sessionName = found.run.sessionName ?? live?.sessionName;

  if (found.run.status === 'running' && live && sessionName) {
    if (config.sessionName !== sessionName && activeScheduleRuns.has(found.task.id)) {
      await waitForScheduleSession(sessionName, 30_000);
    }
    if (config.sessionName === sessionName && boot) {
      pushState();
      return { ...buildAgentState(boot.agent), processing };
    }
  }

  const workspace = scheduleRunWorkspace(found.task, found.run.sessionName);

  if (found.run.sessionName) {
    await initAgent(workspace, found.run.sessionName, mode, {
      coworkProjectId: found.task.coworkProjectId,
      connectedDirs: [],
    });
  } else {
    await setAgentMode(mode);
  }

  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export function clearViewingScheduleRun(): void {
  viewingScheduleRun = null;
  pushState();
}

export async function initAgent(
  projectRoot?: string,
  sessionName?: string,
  agentMode?: AgentMode,
  overrides?: InitAgentOverrides
): Promise<DesktopAgentState> {
  if (settingsReloading) throw new Error('Wait for the settings update to finish.');
  await shutdownBoot();

  setVmBridge(createVmBridge());

  setDesktopBridge({
    openUrl: async (url) => {
      await shell.openExternal(url);
      return true;
    },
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

  const mode = agentMode ?? config?.agentMode ?? desktopSettings.store.read().preferences.defaultMode;
  const workspaceRoot = projectRoot
    ? path.resolve(projectRoot)
    : resolveWorkspaceRoot(mode);

  installSettingsCredentials();
  config = desktopSettings.agentConfig(workspaceRoot);
  config.sessionStoreRoot = sessionStoreRoot();
  if (sessionName) config.sessionName = sessionName;
  if (!config.sessionName) config.sessionName = defaultSessionName(mode);
  config.agentMode = mode;
  config.role = inferRoleFromMode(config.agentMode ?? 'build');
  if (config.agentMode === 'cowork' && !config.permissionMode) {
    config.permissionMode = getCoworkPermissionMode();
  }

  if (overrides) {
    if (overrides.coworkProjectId !== undefined) config.coworkProjectId = overrides.coworkProjectId;
    if (overrides.appendSystemPrompt !== undefined) {
      config.appendSystemPrompt = overrides.appendSystemPrompt;
    }
    if (overrides.connectedDirs !== undefined) config.connectedDirs = overrides.connectedDirs;
  }

  if (config.sessionName) {
    rememberLastSession(config.agentMode ?? 'build', config.sessionName);
  }

  DesignCanvasStore.setContext(sessionStoreRoot(), config.sessionName || 'default');

  setApprovalProjectRoot(config.projectRoot);
  sessionStore = new SessionStore(sessionStoreRoot());
  approvalSession = createApprovalSessionState();

  setQAHandler(async (questions: Question[]) => {
    const qaId = msgId();
    return new Promise<Record<string, string>>((resolve) => {
      pendingQA.set(qaId, { resolve });
      emit('agent:qa-needed', { id: qaId, questions });
    });
  });

  setGlobalApprovalHandler(async (type: ApprovalType, details: string) => {
    if (config?.permissionMode === 'act' && type !== 'file_delete') {
      return [true, 'act-without-asking', false];
    }
    if (config && shouldAutoApprove(type, config, approvalSession)) {
      return [true, 'auto-approved', false];
    }

    const approvalId = msgId();
    return new Promise<[boolean, string, boolean]>((resolve) => {
      pendingApprovals.set(approvalId, { type, details, resolve });
      emit('agent:approval-needed', { id: approvalId, type, details });
    });
  });

  ensureDesktopGlobalDataMigrated();
  boot = await bootstrapAgent(config);
  startScheduleRunner(globalScheduleStoreRoot(), runScheduledTask);
  processing = false;
  pushState();
  return {
    ...buildAgentState(boot.agent),
    processing,
  };
}

export function listSessions(): SessionMeta[] {
  if (!sessionStore) {
    sessionStore = new SessionStore(sessionStoreRoot());
  }
  return sessionStore.list();
}

export async function switchSession(name: string): Promise<DesktopAgentState> {
  const projectId = projectIdFromCoworkSession(name);
  if (projectId && listGlobalCoworkProjects().some((p) => p.id === projectId)) {
    return selectCoworkProject(projectId);
  }
  const mode = sessionModeForName(name);
  const workspace = resolveWorkspaceRoot(mode);
  const fresh = desktopSettings.agentConfig(workspace);
  return initAgent(workspace, name, mode, {
    coworkProjectId: undefined,
    appendSystemPrompt: fresh.appendSystemPrompt,
    connectedDirs: [],
  });
}

export async function createSession(modeOverride?: AgentMode, name?: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');

  if (processing) {
    interruptAgent();
  }

  viewingScheduleRun = null;
  clearSessionTodos();

  const mode = modeOverride ?? config.agentMode ?? 'cowork';

  if (mode === 'cowork') {
    clearCoworkWorkspace();
  } else if (mode === 'build') {
    clearCodeWorkspace();
  }

  const session = name ?? freshSessionName(mode);
  const workspace = resolveWorkspaceRoot(mode);
  const fresh = desktopSettings.agentConfig(workspace);

  return initAgent(workspace, session, mode, {
    coworkProjectId: undefined,
    appendSystemPrompt: fresh.appendSystemPrompt ?? '',
    connectedDirs: [],
  });
}

function resolveCoworkRoot(): string {
  return getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
}

async function requestCoworkFolderPermission(folder: string): Promise<boolean> {
  if (isCoworkFolderGranted(folder)) return true;

  const approvalId = msgId();
  const details =
    `Cowork wants to access this folder:\n${folder}\n\n` +
    'The agent will read and write files here. Allow access?';

  return new Promise<boolean>((resolve) => {
    pendingApprovals.set(approvalId, {
      type: 'dir_create',
      details,
      resolve: ([approved, , always]) => {
        if (approved) grantCoworkFolderAccess(folder, always);
        resolve(approved);
      },
    });
    emit('agent:approval-needed', { id: approvalId, type: 'dir_create', details });
  });
}

export async function setCoworkWorkspaces(
  folders: string[],
  options?: { freshSession?: boolean }
): Promise<DesktopAgentState> {
  if (folders.length === 0) throw new Error('No folder selected');

  const primary = path.resolve(folders[0]!);
  const connected = folders
    .slice(1)
    .map((f) => path.resolve(f))
    .filter((f) => f !== primary);

  for (const folder of [primary, ...connected]) {
    const allowed = await requestCoworkFolderPermission(folder);
    if (!allowed) {
      if (!boot || !config) throw new Error('Agent not initialized');
      return { ...buildAgentState(boot.agent), processing };
    }
  }

  setCoworkWorkspaceFolders(primary, connected);

  const freshSession = options?.freshSession ?? true;
  const session = freshSession
    ? freshSessionName('cowork')
    : config?.sessionName && isCoworkSessionName(config.sessionName)
      ? config.sessionName
      : freshSessionName('cowork');
  const fresh = desktopSettings.agentConfig(primary);
  const persistedConnected = getCoworkConnectedDirs();

  return initAgent(primary, session, 'cowork', {
    coworkProjectId: undefined,
    appendSystemPrompt: fresh.appendSystemPrompt ?? '',
    connectedDirs: persistedConnected,
  });
}

export async function setCoworkWorkspace(folder: string): Promise<DesktopAgentState> {
  const resolved = path.resolve(folder);

  if (boot && config && config.agentMode === 'cowork') {
    const allowed = await requestCoworkFolderPermission(resolved);
    if (!allowed) {
      return { ...buildAgentState(boot.agent), processing };
    }
    setCoworkWorkspaceFolder(resolved);
    const fast = applyWorkspaceRootInPlace(resolved, 'cowork');
    if (fast) return fast;
  }

  return setCoworkWorkspaces([folder], { freshSession: true });
}

export async function addCoworkFolders(folders: string[]): Promise<DesktopAgentState> {
  if (folders.length === 0) throw new Error('No folder selected');

  const incoming = folders.map((f) => path.resolve(f));
  const { primary, connected } = effectiveCoworkFolders();

  if (!primary) {
    return setCoworkWorkspaces(incoming, { freshSession: false });
  }

  const merged: string[] = [];
  const seen = new Set<string>();
  for (const dir of [primary, ...connected, ...incoming]) {
    const resolved = path.resolve(dir);
    if (seen.has(resolved)) continue;
    seen.add(resolved);
    merged.push(resolved);
  }

  return setCoworkWorkspaces(merged, { freshSession: false });
}

async function applyCoworkFoldersWithoutSessionReset(
  primary: string,
  connected: string[]
): Promise<DesktopAgentState> {
  return setCoworkWorkspaces([primary, ...connected], { freshSession: false });
}

export async function removeCoworkFolder(folderPath: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');

  const resolved = path.resolve(folderPath);
  const { primary, connected } = effectiveCoworkFolders();

  if (!primary) {
    return { ...buildAgentState(boot.agent), processing };
  }

  if (sameDir(resolved, primary)) {
    if (connected.length === 0) {
      clearCoworkWorkspace();
      const session = config.sessionName && isCoworkSessionName(config.sessionName)
        ? config.sessionName
        : freshSessionName('cowork');
      const fresh = desktopSettings.agentConfig(getDesktopAppRoot());
      return initAgent(getDesktopAppRoot(), session, 'cowork', {
        coworkProjectId: undefined,
        appendSystemPrompt: fresh.appendSystemPrompt ?? '',
        connectedDirs: [],
      });
    }
    const [newPrimary, ...rest] = connected;
    return applyCoworkFoldersWithoutSessionReset(newPrimary!, rest);
  }

  if (!listHasDir(connected, resolved)) {
    throw new Error('Folder is not in the workspace');
  }

  return applyCoworkFoldersWithoutSessionReset(
    primary,
    connected.filter((d) => !sameDir(d, resolved))
  );
}

export async function setCoworkPrimaryFolder(folderPath: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');

  const resolved = path.resolve(folderPath);
  const { primary, connected } = effectiveCoworkFolders();

  if (!primary) throw new Error('No workspace folder set');
  if (sameDir(resolved, primary)) {
    return { ...buildAgentState(boot.agent), processing };
  }

  const all = [primary, ...connected];
  if (!listHasDir(all, resolved)) {
    throw new Error('Folder is not in the workspace');
  }

  const newConnected = all
    .filter((d) => !sameDir(d, resolved))
    .map((d) => path.resolve(d));

  return applyCoworkFoldersWithoutSessionReset(resolved, newConnected);
}

function applyWorkspaceRootInPlace(resolved: string, mode: AgentMode): DesktopAgentState | null {
  if (!boot || !config || config.agentMode !== mode) return null;
  config.projectRoot = resolved;
  if (boot.agent.workspace) {
    boot.agent.workspace.root = resolved;
  }
  const fresh = desktopSettings.agentConfig(resolved);
  if (fresh.appendSystemPrompt) {
    config.appendSystemPrompt = fresh.appendSystemPrompt;
  }
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function setCodeWorkspace(folder: string): Promise<DesktopAgentState> {
  const resolved = path.resolve(folder);
  setCodeWorkspaceFolder(resolved);

  const fast = applyWorkspaceRootInPlace(resolved, 'build');
  if (fast) return fast;

  const session =
    config?.sessionName && isCodeSessionName(config.sessionName)
      ? config.sessionName
      : lastCodeSessionName ?? defaultSessionName('build');

  return initAgent(resolved, session, 'build', {
    coworkProjectId: undefined,
    appendSystemPrompt: desktopSettings.agentConfig(resolved).appendSystemPrompt,
    connectedDirs: [],
  });
}

export async function setDesignWorkspace(folder: string): Promise<DesktopAgentState> {
  const resolved = path.resolve(folder);
  setDesignWorkspaceFolder(resolved);

  const fast = applyWorkspaceRootInPlace(resolved, 'design');
  if (fast) return fast;

  const session =
    config?.sessionName && isDesignSessionName(config.sessionName)
      ? config.sessionName
      : lastDesignSessionName ?? defaultSessionName('design');

  return initAgent(resolved, session, 'design', {
    coworkProjectId: undefined,
    appendSystemPrompt: desktopSettings.agentConfig(resolved).appendSystemPrompt,
    connectedDirs: [],
  });
}

export async function applyWorkspaceFolder(
  mode: AgentMode,
  folder: string,
): Promise<DesktopAgentState> {
  if (mode === 'build') return setCodeWorkspace(folder);
  if (mode === 'design') return setDesignWorkspace(folder);
  if (mode === 'cowork') return setCoworkWorkspace(folder);
  throw new Error(`Unsupported workspace mode: ${mode}`);
}

export async function setAgentMode(mode: AgentMode): Promise<DesktopAgentState> {
  if (mode === 'finance') {
    if (processing) throw new Error('Stop the current agent turn before opening Finance.');
    const latest = getFinanceStore().list()[0];
    return initAgent(getDesktopAppRoot(), lastFinanceSessionName ?? (latest ? `finance-${latest.id}` : defaultSessionName('finance')), 'finance', { coworkProjectId: undefined, appendSystemPrompt: '', connectedDirs: [] });
  }
  if (mode === 'cowork') {
    const coworkRoot = resolveCoworkRoot();
    const lastProject = config?.coworkProjectId ?? getGlobalLastCoworkProjectId();
    if (lastProject && listGlobalCoworkProjects().some((p) => p.id === lastProject)) {
      return selectCoworkProject(lastProject);
    }

    const session =
      lastCoworkSessionName && isCoworkSessionName(lastCoworkSessionName)
        ? lastCoworkSessionName
        : config?.sessionName && isCoworkSessionName(config.sessionName)
          ? config.sessionName
          : defaultSessionName('cowork');

    return initAgent(coworkRoot, session, 'cowork', {
      coworkProjectId: undefined,
      connectedDirs: getCoworkConnectedDirs(),
    });
  }

  if (mode === 'chat') {
    const session =
      lastChatSessionName && isChatSessionName(lastChatSessionName)
        ? lastChatSessionName
        : config?.sessionName && isChatSessionName(config.sessionName)
          ? config.sessionName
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
      lastDesignSessionName && isDesignSessionName(lastDesignSessionName)
        ? lastDesignSessionName
        : config?.sessionName && isDesignSessionName(config.sessionName)
          ? config.sessionName
          : defaultSessionName('design');

    return initAgent(workspace, session, 'design', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  if (mode === 'datahub') {
    const workspace = resolveWorkspaceRoot('build');
    const session =
      lastDatahubSessionName && isDatahubSessionName(lastDatahubSessionName)
        ? lastDatahubSessionName
        : config?.sessionName && isDatahubSessionName(config.sessionName)
          ? config.sessionName
          : defaultSessionName('datahub');

    return initAgent(workspace, session, 'datahub', {
      coworkProjectId: undefined,
      appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  const workspace = resolveWorkspaceRoot('build');
  const session =
    lastCodeSessionName && isCodeSessionName(lastCodeSessionName)
      ? lastCodeSessionName
      : config?.sessionName && isCodeSessionName(config.sessionName)
        ? config.sessionName
        : defaultSessionName('build');

  return initAgent(workspace, session, 'build', {
    coworkProjectId: undefined,
    appendSystemPrompt: desktopSettings.agentConfig(workspace).appendSystemPrompt,
    connectedDirs: [],
  });
}

/** Select a workspace-specific Finance conversation without mixing its evidence with another business. */
export async function selectFinanceWorkspace(id: string): Promise<DesktopAgentState> {
  if (processing) throw new Error('Wait for the current turn before switching Finance workspaces.');
  getFinanceStore().load(id);
  return initAgent(getDesktopAppRoot(), `finance-${id}`, 'finance', { coworkProjectId: undefined, appendSystemPrompt: '', connectedDirs: [] });
}

/** Capture the exact saved revision for the entire question, including all subsequent tool calls. */
export async function askFinance(id: string, revision: number, question: string): Promise<DesktopAgentState | null> {
  if (!boot || !config?.sessionName || config.agentMode !== 'finance') throw new Error('Open the Finance agent first.');
  if (processing) throw new Error('A turn is already running.');
  if (typeof question !== 'string' || !question.trim() || question.length > 20000) throw new Error('Enter a question up to 20,000 characters.');
  const workspace = getFinanceStore().load(id);
  if (workspace.revision !== revision) throw new Error('Workspace changed. Reload before asking Finance.');
  bindFinanceWorkspace(config.sessionName, workspace);
  await sendMessage(`[Finance workspace ${workspace.name}; ID ${workspace.id}; revision ${workspace.revision}]\n${question}`);
  return getCurrentState();
}

export async function addConnectedFolders(folders: string[]): Promise<DesktopAgentState> {
  return addCoworkFolders(folders);
}

export async function selectCoworkProject(projectId: string): Promise<DesktopAgentState> {
  const project = listGlobalCoworkProjects().find((p) => p.id === projectId);
  if (!project) throw new Error(`Cowork project not found: ${projectId}`);

  saveGlobalCoworkProject({ ...project, updatedAt: new Date().toISOString() });
  setGlobalLastCoworkProjectId(projectId);

  const explicitWorkDir = project.workDir ? path.resolve(project.workDir) : null;
  const workspace = explicitWorkDir ?? getCoworkWorkspaceFolder();

  if (!workspace) {
    if (!config || !boot) throw new Error('Agent not initialized');
    config.coworkProjectId = projectId;
    pushState();
    return { ...buildAgentState(boot.agent), processing };
  }

  if (explicitWorkDir) {
    const allowed = await requestCoworkFolderPermission(explicitWorkDir);
    if (!allowed && boot && config) {
      return { ...buildAgentState(boot.agent), processing };
    }
    setCoworkWorkspaceFolder(explicitWorkDir);
  }

  const envConfig = desktopSettings.agentConfig(workspace);
  const appendSystemPrompt = mergeAppendSystemPrompt(
    envConfig.appendSystemPrompt,
    buildCoworkProjectSystemPrompt(workspace, project)
  );

  return initAgent(workspace, coworkSessionName(projectId), 'cowork', {
    coworkProjectId: projectId,
    appendSystemPrompt,
    connectedDirs: [],
  });
}

function makeCoworkProject(
  partial: Pick<CoworkProject, 'name'> & Partial<CoworkProject>
): CoworkProject {
  const now = new Date().toISOString();
  const id = partial.id ?? `proj-${Date.now()}`;
  return {
    id,
    name: partial.name || `Project ${id.slice(-4)}`,
    description: partial.description,
    instructions: partial.instructions,
    workDir: partial.workDir,
    source: partial.source,
    pinned: partial.pinned ?? false,
    createdAt: partial.createdAt ?? now,
    updatedAt: now,
  };
}

export async function createCoworkProject(
  name: string,
  options?: {
    description?: string;
    instructions?: string;
    workDir?: string;
    source?: CoworkProjectSource;
  }
): Promise<DesktopAgentState> {
  if (!config) throw new Error('Agent not initialized');
  const defaultWorkDir = getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
  const workDir = options?.workDir ? path.resolve(options.workDir) : defaultWorkDir;

  if (options?.workDir) {
    const allowed = await requestCoworkFolderPermission(workDir);
    if (!allowed) {
      return { ...buildAgentState(boot!.agent), processing };
    }
    setCoworkWorkspaceFolder(workDir);
  }

  const project = makeCoworkProject({
    name,
    description: options?.description,
    instructions: options?.instructions,
    workDir,
    source: options?.source ?? 'scratch',
  });
  saveGlobalCoworkProject(project);
  return selectCoworkProject(project.id);
}

export async function updateCoworkProject(project: CoworkProject): Promise<DesktopAgentState> {
  if (!config) throw new Error('Agent not initialized');
  const existing = listGlobalCoworkProjects().find((p) => p.id === project.id);
  if (!existing) throw new Error(`Cowork project not found: ${project.id}`);

  saveGlobalCoworkProject({
    ...existing,
    ...project,
    updatedAt: new Date().toISOString(),
  });

  if (config.coworkProjectId === project.id) {
    return selectCoworkProject(project.id);
  }
  pushState();
  return { ...buildAgentState(boot!.agent), processing };
}

export async function deleteCoworkProjectById(projectId: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');
  deleteGlobalCoworkProject(projectId);

  if (config.coworkProjectId === projectId) {
    const workspace = resolveCoworkRoot();
    return initAgent(workspace, `cowork-${Date.now()}`, 'cowork', {
      coworkProjectId: undefined,
      connectedDirs: [],
    });
  }
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function importCoworkFromChat(sessionName?: string): Promise<DesktopAgentState> {
  if (!config) throw new Error('Agent not initialized');
  const workDir = getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
  const chatSession = sessionName ?? lastChatSessionName ?? undefined;

  let summary = 'Imported from Chat session.';
  if (chatSession) {
    const store = new SessionStore(sessionStoreRoot());
    const loaded = store.load(chatSession);
    if (loaded?.length) {
      const lines = loaded
        .filter((m) => m.getType() === 'human' || m.getType() === 'ai')
        .slice(-6)
        .map((m) => `${m.getType()}: ${String(m.content).slice(0, 200)}`);
      summary = `Imported from chat session "${chatSession}":\n\n${lines.join('\n\n')}`;
    }
  }

  const name = `Imported ${new Date().toISOString().slice(0, 10)}`;
  return createCoworkProject(name, {
    description: 'Imported from Chat',
    instructions: summary,
    source: 'import',
    workDir,
  });
}

export async function setPermissionMode(mode: PermissionMode): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');
  config.permissionMode = mode;
  setCoworkPermissionMode(mode);
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function saveScheduledTask(input: ScheduleInput): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');
  const storeRoot = globalScheduleStoreRoot();
  const runWorkDir = input.workDir
    ? path.resolve(input.workDir)
    : getCoworkWorkspaceFolder() ?? getCodeWorkspaceFolder() ?? getDesktopAppRoot();
  const now = new Date().toISOString();
  const cron = frequencyToCron(input.frequency, input.customCron);
  const enabled = input.enabled ?? (input.frequency !== 'manual' && cron.length > 0);
  const existing = input.id ? findGlobalScheduleById(input.id) ?? undefined : undefined;

  const task: ScheduledTask = {
    id: input.id ?? `sched-${Date.now()}`,
    name: input.name,
    description: input.description,
    prompt: input.prompt,
    frequency: input.frequency,
    cron,
    agentMode: existing?.agentMode ?? 'cowork',
    enabled,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    coworkProjectId: input.coworkProjectId ?? config.coworkProjectId,
    workDir: runWorkDir,
    permissionMode: input.permissionMode ?? config.permissionMode,
    createdWith: input.createdWith ?? existing?.createdWith ?? 'manual',
  };

  saveGlobalSchedule(task);
  startScheduleRunner(storeRoot, runScheduledTask);
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function removeScheduledTask(taskId: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');
  deleteGlobalSchedule(taskId);
  startScheduleRunner(globalScheduleStoreRoot(), runScheduledTask);
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export function getSchedules(): ScheduledTask[] {
  return listGlobalSchedules();
}

export function resolveApproval(id: string, choice: 'once' | 'always' | 'deny'): void {
  const pending = pendingApprovals.get(id);
  if (!pending || !config) return;
  pendingApprovals.delete(id);

  const result = applyApprovalChoice(
    choice,
    pending.type,
    pending.details,
    config,
    approvalSession,
    config.projectRoot
  );
  pending.resolve(result);
}

export function resolveQA(id: string, answers: Record<string, string>): void {
  const pending = pendingQA.get(id);
  if (!pending) return;
  pendingQA.delete(id);
  pending.resolve(answers);
}

export function cancelQA(id: string): void {
  const pending = pendingQA.get(id);
  if (!pending) return;
  pendingQA.delete(id);
  pending.resolve({});
}

function commandUiHooks() {
  return {
    appendLiveMessage,
    msgId,
    setProcessing: (proc: boolean, status?: string) => {
      processing = proc;
      emit('agent:processing', { processing: proc, status });
    },
    pushState,
  };
}

export function listSlashCommands(): SlashCommandInfo[] {
  if (!boot) return [];
  return boot.pluginHost.registry.listCommands().map((cmd) => ({
    name: cmd.name,
    aliases: cmd.aliases,
    help: cmd.help,
    usage: cmd.usage,
  }));
}

function resolveMessageAttachments(
  staged?: StagedAttachmentInput[],
  existing?: MessageAttachment[],
): MessageAttachment[] {
  if (existing?.length) return existing;
  if (!staged?.length || !config) return [];
  return stageAttachments(sessionStoreRoot(), config.sessionName || 'default', staged);
}

export async function sendMessage(
  text: string,
  attachmentInputs?: StagedAttachmentInput[],
  existingAttachments?: MessageAttachment[],
): Promise<boolean> {
  if (!boot || !config || processing || settingsReloading) return false;
  if (desktopSettings.snapshot().needsSetup) {
    emit('agent:setup-required', {});
    return false;
  }
  const trimmed = text.trim();
  const savedAttachments = resolveMessageAttachments(attachmentInputs, existingAttachments);
  if (!trimmed && savedAttachments.length === 0) return false;

  const mode = config.agentMode ?? 'build';
  if (!hasWorkspaceFolder(mode)) {
    emit('agent:folder-required', { mode });
    return false;
  }

  processing = true;
  emit('agent:turn-start', {});
  emit('agent:processing', { processing: true, status: 'thinking...' });

  appendLiveMessage({
    id: msgId(),
    role: 'user',
    content: trimmed || '(attachments only)',
    kind: 'text',
    timestamp: new Date().toISOString(),
    attachments: savedAttachments.length > 0 ? savedAttachments : undefined,
  });

  const startTime = Date.now();

  if (trimmed.startsWith('/')) {
    try {
      const ctx = buildCommandContext(
        boot,
        boot.pluginHost.registry,
        commandUiHooks(),
        trimmed
      );
      await boot.pluginHost.registry.handle(trimmed, ctx);
      boot.agent.saveHistory();
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      emit('agent:turn-complete', { duration });
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      emit('agent:error', { message });
    } finally {
      boot.agent.saveHistory();
      processing = false;
      emit('agent:processing', { processing: false });
      pushState();
      emit('agent:turn-end', {});
    }
    return true;
  }

  const agent = boot.agent;
  const signal = createRunSignal();
  let attachedContext: string | undefined;

  if (savedAttachments.length > 0) {
    attachedContext = ingestAttachmentsForAgent(agent, savedAttachments);
  }

  try {
    let lastToolLabel = '';

    (agent as any).onToolStart = (name: unknown, input: unknown) => {
      // Clear any partial streamed tokens from before the tool call so stale text doesn't linger
      streamedText = '';
      emit('agent:stream-end', { text: '' });

      const toolName = normalizeToolName(name);
      const label = toolActivityLabel(toolName, input);
      lastToolLabel = label;
      appendLiveMessage({
        id: msgId(),
        role: 'activity',
        content: label,
        kind: 'text',
        timestamp: new Date().toISOString(),
      });
      const target = toolInputLabel(input);
      emit('agent:tool-start', { action: toolActionLabel(toolName), target });
      if (toolName === 'datahub_browser') {
        emit('agent:browser-opened', { sessionName: config?.sessionName });
      }
    };

    (agent as any).onToolEnd = (name: unknown, output: unknown) => {
      const toolName = normalizeToolName(name);
      const content = normalizeToolResult(output);
      if (shouldShowFileDiff(toolName, content)) {
        const parsed = parseFileChange(content);
        appendLiveMessage({
          id: msgId(),
          role: 'tool',
          content,
          kind: 'diff',
          meta: parsed.filePath,
          timestamp: new Date().toISOString(),
        });
      } else if (shouldShowToolOutput(toolName, content)) {
        const attachments = extractScreenshotAttachments(
          sessionStoreRoot(),
          config?.sessionName || 'default',
          output
        );
        appendLiveMessage({
          id: msgId(),
          role: 'tool',
          content,
          kind: 'output',
          meta: lastToolLabel,
          timestamp: new Date().toISOString(),
          attachments: attachments.length > 0 ? attachments : undefined,
        });
      }
      emit('agent:tool-end', { name: toolName, output: content.slice(0, 500) });
      if (toolName === 'plan_task' || toolName === 'update_todos' || DESIGN_CANVAS_TOOLS.has(toolName)) {
        pushState();
        if (DESIGN_CANVAS_TOOLS.has(toolName)) {
          emit('agent:canvas-updated', { designDocument: loadDesignDocument() });
        }
      }
    };

    const callbacks = [createDesktopModelCallbacks(agent.config.stream, emit, content => {
      const formatted = formatAssistantContent(content);
      if (formatted) appendLiveMessage({ id: msgId(), role: 'assistant', content: formatted,
        model: agent.config.model, kind: 'markdown', timestamp: new Date().toISOString() });
    })];

    await agent.invoke(trimmed || 'Please review the attached files.', attachedContext, undefined, {
      callbacks,
      signal,
      invokeOptions: savedAttachments.length > 0 ? { attachments: savedAttachments } : undefined,
    });

    if (agent.lastAutoCompact) {
      appendLiveMessage({
        id: msgId(),
        role: 'activity',
        content: `Auto-compacted context — ${agent.lastAutoCompact}`,
        kind: 'text',
        timestamp: new Date().toISOString(),
      });
      agent.lastAutoCompact = undefined;
    }

    agent.saveHistory();

    const duration = ((Date.now() - startTime) / 1000).toFixed(1);
    emit('agent:turn-complete', { duration });
    return true;
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    if (!isRunAborted(signal) && message !== 'Interrupted') {
      emit('agent:error', { message });
    } else {
      emit('agent:interrupted', {});
    }
    return false;
  } finally {
    agent.saveHistory();
    delete (agent as any).onToolStart;
    delete (agent as any).onToolEnd;
    clearRunSignal();
    processing = false;
    emit('agent:processing', { processing: false });
    pushState();
    emit('agent:turn-end', {});
  }
}

export function interruptAgent(): void {
  if (config?.sessionName) dataHubBrowser.pause(config.sessionName,'interrupted');
  abortRun();
  processing = false;
  emit('agent:processing', { processing: false });
  emit('agent:turn-end', {});
  emit('agent:interrupted', {});
}

/** Change workspace folder for the active mode; preserves current session. */
export async function pickProjectRoot(folder: string): Promise<DesktopAgentState> {
  const mode = config?.agentMode ?? 'build';

  if (mode === 'cowork') {
    return setCoworkWorkspace(folder);
  }

  if (mode === 'build') {
    return setCodeWorkspace(folder);
  }

  if (mode === 'design') {
    return setDesignWorkspace(folder);
  }

  if (!boot || !config) throw new Error('Agent not initialized');
  return { ...buildAgentState(boot.agent), processing };
}

export function getCurrentState(): DesktopAgentState | null {
  if (!boot || !config) return null;
  return {
    ...buildAgentState(boot.agent),
    processing,
  };
}

/** List files inside a cowork/code workspace folder (for sidebar browser). */
export function listFolderFiles(
  rootDir: string,
  relativePath?: string
): DesktopAgentState['workspaceFiles'] {
  const root = path.resolve(rootDir);
  return listFolderContents(root, relativePath ?? '').map((f) => ({
    name: f.name,
    path: f.path,
    type: f.type,
    isDirectory: f.isDirectory,
    rootDir: root,
  }));
}
