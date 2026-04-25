import { BrowserWindow, shell, clipboard, Notification } from 'electron';
import { setDesktopBridge } from '@agentbuild/core/services/desktopBridge.js';
import type { AgentInstance } from '@agentbuild/core/types/agent_instance.js';
import { getAllSubagentEntries } from '@agentbuild/core/services/subagentRegistry.js';
import { setVmBridge } from '@agentbuild/core/services/vmBridge.js';
import { createVmBridge, checkVmReadiness } from './vm/vmService.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import { ConfigManager } from '@agentbuild/core/config/loader.js';
import { bootstrapAgent } from '@agentbuild/core/services/bootstrap/agentBootstrap.js';
import type { BootstrappedAgent } from '@agentbuild/core/types/bootstrap.js';
import { SessionStore } from '@agentbuild/core/services/sessionStore.js';
import { setApprovalProjectRoot, setGlobalApprovalHandler } from '@agentbuild/core/services/approval.js';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '@agentbuild/core/services/approvalChoice.js';
import type { ApprovalSessionState } from '@agentbuild/core/types/approval_session.js';
import { setQAHandler } from '@agentbuild/core/services/qa.js';
import type { Question } from '@agentbuild/core/types/qa.js';
import { parseMessageContent } from '@agentbuild/client/utils/messageContent.js';
import { parseFileChange } from '@agentbuild/client/utils/formatFileChange.js';
import { abortRun, createRunSignal, clearRunSignal, isRunAborted } from '@agentbuild/core/services/interrupt.js';
import { AgentConfig, ApprovalType, ContextUsage } from '@agentbuild/core/types/core.js';
import { SessionMeta } from '@agentbuild/core/types/session.js';
import {
  normalizeToolName,
  normalizeToolResult,
  toolInputLabel,
  toolActionLabel,
  shouldShowFileDiff,
  shouldShowToolOutput,
} from '@agentbuild/core/utils/toolResult.js';
import type { ChatMessage, DesktopAgentState, DeliverableFile, SlashCommandInfo } from '../shared/types.js';
import { buildCommandContext } from './commandBridge.js';
import {
  listCoworkProjects,
  saveCoworkProject,
  deleteCoworkProject,
  listWorkspaceFiles,
  coworkSessionName,
  isCoworkSessionName,
  projectIdFromCoworkSession,
  setLastCoworkProjectId,
  getLastCoworkProjectId,
  buildCoworkProjectSystemPrompt,
} from '@agentbuild/core/services/coworkProjectStore.js';
import {
  getCoworkPermissionMode,
  setCoworkPermissionMode,
} from '@agentbuild/core/services/coworkPrefsStore.js';
import {
  listSchedules,
  saveSchedule,
  deleteSchedule,
} from '@agentbuild/core/services/scheduleStore.js';
import { frequencyToCron } from '@agentbuild/core/utils/scheduleFrequency.js';
import type { CoworkProject, CoworkProjectSource } from '@agentbuild/core/types/cowork.js';
import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { ScheduleInput } from '../shared/types/workspace.js';
import {
  getCoworkWorkspaceFolder,
  setCoworkWorkspaceFolder,
  isCoworkFolderGranted,
  grantCoworkFolderAccess,
} from '@agentbuild/core/services/coworkWorkspaceStore.js';
import { inferRoleFromMode } from '@agentbuild/core/agent/roles.js';
import { startScheduleRunner, stopScheduleRunner } from './scheduleRunner.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import * as fs from 'fs';
import * as path from 'path';

export type { ChatMessage, DesktopAgentState };

let boot: BootstrappedAgent | null = null;
let config: AgentConfig | null = null;
let sessionStore: SessionStore | null = null;
let processing = false;
let approvalSession: ApprovalSessionState = createApprovalSessionState();
/** Last build (code) session — restored when switching Code ↔ Cowork/Chat. */
let lastBuildSessionName: string | null = null;
/** Last chat session — restored when switching Chat ↔ other modes. */
let lastChatSessionName: string | null = null;

function isChatSessionName(name: string): boolean {
  return name.startsWith('chat-');
}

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

function messagesFromAgent(agent: AgentInstance): ChatMessage[] {
  const out: ChatMessage[] = [];
  let index = 0;
  const rawMessages = agent.context.state.messages;

  for (let msgIndex = 0; msgIndex < rawMessages.length; msgIndex++) {
    const m = rawMessages[msgIndex];
    const type = m.getType();
    if (type === 'human') {
      out.push({
        id: `hist-${index++}`,
        role: 'user',
        content: String(m.content).trim(),
        kind: 'text',
        timestamp: new Date().toISOString(),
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
        });
      }
    } else if (type === 'ai') {
      const text = formatAssistantContent(m.content).trim();
      if (text) {
        out.push({
          id: `hist-${index++}`,
          role: 'assistant',
          content: text,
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
    return agent.context.getContextUsage();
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

function buildAgentState(agent: AgentInstance): Omit<DesktopAgentState, 'processing'> {
  const messages = messagesFromAgent(agent);
  const workspaceDir = config!.projectRoot;
  return {
    projectRoot: workspaceDir,
    sessionName: config!.sessionName || 'default',
    model: config!.model,
    agentMode: config!.agentMode ?? 'build',
    role: agent.role,
    messages,
    contextUsage: getAgentContextUsage(agent),
    subagents: getAllSubagentEntries(),
    vmStatus: checkVmReadiness(),
    coworkProjects: listCoworkProjects(resolveCoworkRoot(workspaceDir)),
    coworkProjectId: config!.coworkProjectId,
    connectedDirs: config!.connectedDirs ?? [],
    coworkWorkspaceFolder: getCoworkWorkspaceFolder(),
    deliverables: listDeliverables(workspaceDir),
    schedules: listSchedules(workspaceDir),
    permissionMode: config!.permissionMode ?? getCoworkPermissionMode(),
    workspaceFiles: listWorkspaceFiles(workspaceDir).map((f) => ({
      name: f.name,
      path: f.path,
      type: f.type,
      isDirectory: f.isDirectory,
    })),
    contextFiles: extractContextFiles(messages),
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
  stopScheduleRunner();
  if (boot) {
    await boot.mcpHost.shutdown();
    boot = null;
  }
}

async function runScheduledTask(task: ScheduledTask): Promise<void> {
  if (!boot || processing) return;
  emit('agent:scheduled-run', { name: task.name });
  await sendMessage(`[Scheduled: ${task.name}] ${task.prompt}`);
}

export async function initAgent(
  projectRoot?: string,
  sessionName?: string,
  agentMode?: AgentMode,
  overrides?: InitAgentOverrides
): Promise<DesktopAgentState> {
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

  config = ConfigManager.loadFromEnv(projectRoot);
  if (sessionName) config.sessionName = sessionName;
  if (!config.sessionName) config.sessionName = `session-${Date.now()}`;
  if (agentMode) config.agentMode = agentMode;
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

  if (config.sessionName && !isCoworkSessionName(config.sessionName)) {
    if (config.agentMode === 'chat' && isChatSessionName(config.sessionName)) {
      lastChatSessionName = config.sessionName;
    } else if (config.agentMode === 'build' && !isChatSessionName(config.sessionName)) {
      lastBuildSessionName = config.sessionName;
    }
  }

  setApprovalProjectRoot(config.projectRoot);
  sessionStore = new SessionStore(config.projectRoot);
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

  boot = await bootstrapAgent(config);
  startScheduleRunner(config.projectRoot, runScheduledTask);
  processing = false;
  pushState();
  return {
    ...buildAgentState(boot.agent),
    processing,
  };
}

export function listSessions(): SessionMeta[] {
  if (!sessionStore && config) {
    sessionStore = new SessionStore(config.projectRoot);
  }
  if (!sessionStore) return [];
  return sessionStore.list();
}

export async function switchSession(name: string): Promise<DesktopAgentState> {
  const root = config?.projectRoot || process.cwd();
  const projectId = projectIdFromCoworkSession(name);
  if (projectId && listCoworkProjects(root).some((p) => p.id === projectId)) {
    return selectCoworkProject(projectId);
  }
  const fresh = ConfigManager.loadFromEnv(root);
  const mode: AgentMode = isChatSessionName(name) ? 'chat' : 'build';
  return initAgent(root, name, mode, {
    coworkProjectId: undefined,
    appendSystemPrompt: fresh.appendSystemPrompt,
    connectedDirs: [],
  });
}

export async function createSession(name?: string): Promise<DesktopAgentState> {
  const root = config?.projectRoot || process.cwd();
  const session = name || `chat-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}`;
  return initAgent(root, session, config?.agentMode);
}

function resolveCoworkRoot(anchorRoot: string): string {
  return getCoworkWorkspaceFolder() ?? anchorRoot;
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

export async function setCoworkWorkspace(folder: string): Promise<DesktopAgentState> {
  const resolved = path.resolve(folder);
  const allowed = await requestCoworkFolderPermission(resolved);
  if (!allowed) {
    if (!boot || !config) throw new Error('Agent not initialized');
    return { ...buildAgentState(boot.agent), processing };
  }

  setCoworkWorkspaceFolder(resolved);

  const lastProject = config?.coworkProjectId ?? getLastCoworkProjectId(resolved);
  if (lastProject && listCoworkProjects(resolved).some((p) => p.id === lastProject)) {
    return selectCoworkProject(lastProject);
  }

  return initAgent(resolved, `cowork-${Date.now()}`, 'cowork', {
    coworkProjectId: undefined,
    connectedDirs: [],
  });
}

export async function setAgentMode(mode: AgentMode): Promise<DesktopAgentState> {
  const anchorRoot = config?.projectRoot || process.cwd();

  if (mode === 'cowork') {
    const coworkRoot = resolveCoworkRoot(anchorRoot);
    const lastProject = config?.coworkProjectId ?? getLastCoworkProjectId(coworkRoot);
    if (lastProject && listCoworkProjects(coworkRoot).some((p) => p.id === lastProject)) {
      return selectCoworkProject(lastProject);
    }
    return initAgent(coworkRoot, `cowork-${Date.now()}`, 'cowork', {
      coworkProjectId: undefined,
      connectedDirs: [],
    });
  }

  if (mode === 'chat') {
    const root = anchorRoot;
    const session =
      lastChatSessionName && isChatSessionName(lastChatSessionName)
        ? lastChatSessionName
        : config?.sessionName && isChatSessionName(config.sessionName)
          ? config.sessionName
          : `chat-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}`;

    return initAgent(root, session, 'chat', {
      coworkProjectId: undefined,
      appendSystemPrompt: ConfigManager.loadFromEnv(root).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  const root = anchorRoot;
  const session =
    lastBuildSessionName && !isCoworkSessionName(lastBuildSessionName) && !isChatSessionName(lastBuildSessionName)
      ? lastBuildSessionName
      : config?.sessionName &&
          !isCoworkSessionName(config.sessionName) &&
          !isChatSessionName(config.sessionName)
        ? config.sessionName
        : `session-${Date.now()}`;

  return initAgent(root, session, 'build', {
    coworkProjectId: undefined,
    appendSystemPrompt: ConfigManager.loadFromEnv(root).appendSystemPrompt,
    connectedDirs: [],
  });
}

/** @deprecated Use setCoworkWorkspace for single-folder Cowork scope. */
export async function addConnectedFolders(folders: string[]): Promise<DesktopAgentState> {
  if (folders.length === 0) throw new Error('No folder selected');
  return setCoworkWorkspace(folders[0]!);
}

export async function selectCoworkProject(projectId: string): Promise<DesktopAgentState> {
  const anchor = config?.projectRoot || process.cwd();
  const indexRoot = resolveCoworkRoot(anchor);
  const project = listCoworkProjects(indexRoot).find((p) => p.id === projectId);
  if (!project) throw new Error(`Cowork project not found: ${projectId}`);

  saveCoworkProject(indexRoot, { ...project, updatedAt: new Date().toISOString() });
  setLastCoworkProjectId(indexRoot, projectId);

  const workDir = project.workDir ? path.resolve(project.workDir) : indexRoot;
  if (workDir !== indexRoot) {
    const allowed = await requestCoworkFolderPermission(workDir);
    if (!allowed && boot && config) {
      return { ...buildAgentState(boot.agent), processing };
    }
    setCoworkWorkspaceFolder(workDir);
  }

  const envConfig = ConfigManager.loadFromEnv(workDir);
  const appendSystemPrompt = mergeAppendSystemPrompt(
    envConfig.appendSystemPrompt,
    buildCoworkProjectSystemPrompt(workDir, project)
  );

  return initAgent(workDir, coworkSessionName(projectId), 'cowork', {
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
  const indexRoot = resolveCoworkRoot(config.projectRoot);
  const workDir = options?.workDir ? path.resolve(options.workDir) : indexRoot;

  if (workDir !== indexRoot) {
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
  saveCoworkProject(indexRoot, project);
  return selectCoworkProject(project.id);
}

export async function updateCoworkProject(project: CoworkProject): Promise<DesktopAgentState> {
  if (!config) throw new Error('Agent not initialized');
  const root = resolveCoworkRoot(config.projectRoot);
  const existing = listCoworkProjects(root).find((p) => p.id === project.id);
  if (!existing) throw new Error(`Cowork project not found: ${project.id}`);

  saveCoworkProject(root, {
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
  const root = resolveCoworkRoot(config.projectRoot);
  deleteCoworkProject(root, projectId);

  if (config.coworkProjectId === projectId) {
    return initAgent(root, `cowork-${Date.now()}`, 'cowork', {
      coworkProjectId: undefined,
      connectedDirs: [],
    });
  }
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function importCoworkFromChat(sessionName?: string): Promise<DesktopAgentState> {
  if (!config) throw new Error('Agent not initialized');
  const root = resolveCoworkRoot(config.projectRoot);
  const chatSession = sessionName ?? lastChatSessionName ?? undefined;

  let summary = 'Imported from Chat session.';
  if (chatSession) {
    const store = new SessionStore(root);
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
    workDir: root,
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
  const root = input.workDir ? path.resolve(input.workDir) : config.projectRoot;
  const now = new Date().toISOString();
  const cron = frequencyToCron(input.frequency, input.customCron);
  const enabled = input.enabled ?? (input.frequency !== 'manual' && cron.length > 0);

  const task: ScheduledTask = {
    id: input.id ?? `sched-${Date.now()}`,
    name: input.name,
    description: input.description,
    prompt: input.prompt,
    frequency: input.frequency,
    cron,
    agentMode: 'cowork',
    enabled,
    createdAt: now,
    updatedAt: now,
    coworkProjectId: input.coworkProjectId ?? config.coworkProjectId,
    workDir: root,
    permissionMode: input.permissionMode ?? config.permissionMode,
    createdWith: input.createdWith ?? 'manual',
  };

  saveSchedule(root, task);
  startScheduleRunner(config.projectRoot, runScheduledTask);
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export async function removeScheduledTask(taskId: string): Promise<DesktopAgentState> {
  if (!config || !boot) throw new Error('Agent not initialized');
  deleteSchedule(config.projectRoot, taskId);
  startScheduleRunner(config.projectRoot, runScheduledTask);
  pushState();
  return { ...buildAgentState(boot.agent), processing };
}

export function getSchedules(): ScheduledTask[] {
  if (!config) return [];
  return listSchedules(config.projectRoot);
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

export async function sendMessage(text: string): Promise<void> {
  if (!boot || !config || processing) return;
  const trimmed = text.trim();
  if (!trimmed) return;

  processing = true;
  emit('agent:turn-start', {});
  emit('agent:processing', { processing: true, status: 'thinking...' });

  appendLiveMessage({
    id: msgId(),
    role: 'user',
    content: trimmed,
    kind: 'text',
    timestamp: new Date().toISOString(),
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
      processing = false;
      emit('agent:processing', { processing: false });
      pushState();
      emit('agent:turn-end', {});
    }
    return;
  }

  const agent = boot.agent;
  const signal = createRunSignal();

  try {
    let streamedText = '';
    let lastToolLabel = '';

    (agent as any).onToolStart = (name: unknown, input: unknown) => {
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
        appendLiveMessage({
          id: msgId(),
          role: 'tool',
          content,
          kind: 'output',
          meta: lastToolLabel,
          timestamp: new Date().toISOString(),
        });
      }
      emit('agent:tool-end', { name: toolName, output: content.slice(0, 500) });
    };

    const callbacks = [
      {
        handleLLMStart() {
          streamedText = '';
          emit('agent:stream-start', {});
        },
        handleLLMNewToken(token: string) {
          streamedText += token;
          emit('agent:stream-token', { token, full: streamedText });
        },
        handleLLMEnd(output: any) {
          const message = output.generations?.[0]?.[0]?.message;
          if (message) {
            const formatted = formatAssistantContent(message.content);
            if (formatted) {
              appendLiveMessage({
                id: msgId(),
                role: 'assistant',
                content: formatted,
                kind: 'markdown',
                timestamp: new Date().toISOString(),
              });
            }
          }
          emit('agent:stream-end', { text: streamedText });
          streamedText = '';
        },
      },
    ];

    await agent.invoke(trimmed, undefined, undefined, { callbacks, signal });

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
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : String(e);
    if (!isRunAborted(signal) && message !== 'Interrupted') {
      emit('agent:error', { message });
    } else {
      emit('agent:interrupted', {});
    }
  } finally {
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
  abortRun();
  processing = false;
  emit('agent:processing', { processing: false });
  emit('agent:turn-end', {});
  emit('agent:interrupted', {});
}

/** Change workspace anchor (footer folder picker); preserves current mode. */
export async function pickProjectRoot(folder: string): Promise<DesktopAgentState> {
  const mode = config?.agentMode ?? 'build';

  if (mode === 'cowork') {
    return setCoworkWorkspace(folder);
  }

  if (mode === 'chat') {
    const session =
      lastChatSessionName && isChatSessionName(lastChatSessionName)
        ? lastChatSessionName
        : `chat-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}`;
    return initAgent(folder, session, 'chat', {
      coworkProjectId: undefined,
      appendSystemPrompt: ConfigManager.loadFromEnv(folder).appendSystemPrompt,
      connectedDirs: [],
    });
  }

  const session =
    lastBuildSessionName && !isCoworkSessionName(lastBuildSessionName) && !isChatSessionName(lastBuildSessionName)
      ? lastBuildSessionName
      : `session-${Date.now()}`;

  return initAgent(folder, session, 'build', {
    coworkProjectId: undefined,
    appendSystemPrompt: ConfigManager.loadFromEnv(folder).appendSystemPrompt,
    connectedDirs: [],
  });
}

export function getCurrentState(): DesktopAgentState | null {
  if (!boot || !config) return null;
  return {
    ...buildAgentState(boot.agent),
    processing,
  };
}