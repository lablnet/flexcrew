import { pendingWakeUp } from '@flexcrew/core/services/agent/wakeUps.js';
import { sessionRuntimes, todayUsage } from './sessionRuntimes.js';
import { ZERO_USAGE, describeBudgetBreach } from '@flexcrew/core/services/budget/usageBudget.js';
import type { BranchStore } from '@flexcrew/core/services/session/conversationBranches.js';
import { listWorkspaceArtifacts } from '@flexcrew/core/services/skills/SkillArtifacts.js';
import { skillInfoForRole } from '@flexcrew/core/services/skills/SkillAccess.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { parseFileChange } from '@flexcrew/client/utils/formatFileChange.js';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import type { AgentConfig,ContextUsage } from '@flexcrew/core/types/core.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { DesignDocument } from '@flexcrew/core/types/design.js';
import type { DiagramDocument } from '@flexcrew/core/types/diagram.js';
import {
  getSubagentEntriesFor,
  getSessionTodos,
  listWorkspaceFiles,
  getCoworkPermissionMode,
  getCoworkWorkspaceFolder,
  getCoworkConnectedDirs,
  getCodeWorkspaceFolder,
  getDesignWorkspaceFolder,
  getDiagramWorkspaceFolder,
  DesignCanvasStore,
  DiagramStore,
  createSkillRegistry,
} from '@flexcrew/core';
import type { ChatMessage,DesktopAgentState,DeliverableFile,SkillInfo } from '../../shared/types.js';
import { checkVmReadiness } from '../vm/vmService.js';
import { listGlobalCoworkProjects,listGlobalSchedules } from '../desktopGlobalStore.js';
import { messagesFromAgent } from './messages.js';

export function loadDesignDocument(config: AgentConfig | null, sessionRoot: string): DesignDocument | null {
  if (!config?.sessionName) return null;
  try {
    return DesignCanvasStore.loadForSession(sessionRoot, config.sessionName);
  } catch {
    return null;
  }
}

export function loadDiagramDocument(config: AgentConfig | null, sessionRoot: string): DiagramDocument | null {
  if (!config?.sessionName) return null;
  try {
    return DiagramStore.loadForSession(sessionRoot, config.sessionName);
  } catch {
    return null;
  }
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

/**
 * Resolves `candidate` against the chat's local workspace roots and returns the absolute path
 * only when it points to an existing local file inside one of those roots. Rejects tool labels
 * (like "Remote machines"), remote server paths (like `/var/log/auth.log`), and missing files.
 */
function resolveLocalContextFile(candidate: string, allowedRoots: readonly string[]): string | null {
  const trimmed = candidate.trim();
  if (!trimmed || /[\u0000-\u001f]/.test(trimmed)) return null;
  for (const root of allowedRoots) {
    if (!root) continue;
    const resolvedRoot = path.resolve(root);
    const resolved = path.isAbsolute(trimmed) ? path.resolve(trimmed) : path.resolve(resolvedRoot, trimmed);
    if (resolved !== resolvedRoot && !resolved.startsWith(resolvedRoot + path.sep)) continue;
    try {
      if (fs.statSync(resolved).isFile()) return resolved;
    } catch { /* missing or unreadable */ }
  }
  return null;
}

export function extractContextFiles(
  messages: ChatMessage[],
  allowedRoots: readonly string[],
): Array<{ name: string; path: string; type: string }> {
  const seen = new Set<string>();
  const out: Array<{ name: string; path: string; type: string }> = [];

  const add = (candidate: string) => {
    const resolved = resolveLocalContextFile(candidate, allowedRoots);
    if (!resolved || seen.has(resolved)) return;
    seen.add(resolved);
    const name = path.basename(resolved);
    const ext = path.extname(name).slice(1).toLowerCase() || 'file';
    out.push({ name, path: resolved, type: ext });
  };

  for (const msg of messages) {
    // Only diff messages carry a file path in `meta`; tool outputs carry human labels like "Remote machines".
    if (msg.kind === 'diff') {
      const parsed = parseFileChange(msg.content);
      if (!parsed.machine) add(msg.meta || parsed.filePath);
    }
    const matches = msg.content.match(/(?:^|\s)([\w./-]+\.\w{1,8})(?:\s|$|:)/g);
    if (matches) {
      for (const m of matches) add(m.trim());
    }
  }
  return out.slice(0, 30);
}

function listDeliverables(projectRoot: string): DeliverableFile[] {
  return listWorkspaceArtifacts(projectRoot).map(artifact => ({
    name: path.basename(artifact.path), path: artifact.path, purpose: artifact.purpose,
  }));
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

function listSkillsForState(workspaceDir: string, config: AgentConfig, agent: AgentInstance): SkillInfo[] {
  try {
    const reg = createSkillRegistry(workspaceDir, agent.pluginSkills);
    return skillInfoForRole(reg.listAll(), agent.role, config);
  } catch {
    return [];
  }
}

function sessionUsage(sessionName: string | undefined): DesktopAgentState['usage'] {
  const runtime = sessionName ? sessionRuntimes().get(sessionName) : undefined;
  return { session: runtime?.usage ?? ZERO_USAGE, day: todayUsage() };
}

/** Why this chat is held at a spending limit, in words for the banner; null while it may run. */
function budgetPause(sessionName: string | undefined): DesktopAgentState['budgetPause'] {
  const breach = sessionName ? sessionRuntimes().get(sessionName)?.gate.paused : null;
  return breach ? { key: breach.key, message: describeBudgetBreach(breach) } : null;
}

export function buildAgentState(agent: AgentInstance, config: AgentConfig, sessionRoot: string, viewingScheduleRun: DesktopAgentState['viewingScheduleRun'], branches: BranchStore): Omit<DesktopAgentState, 'processing'> {
  const messages = messagesFromAgent(agent, sessionRoot, branches);
  const workspaceDir = config.projectRoot;
  const mode = config.agentMode ?? 'build';
  return {
    projectRoot: workspaceDir,
    sessionName: config.sessionName || 'default',
    model: config.model,
    agentMode: mode,
    role: agent.role,
    messages,
    contextUsage: getAgentContextUsage(agent),
    // Only this chat's helpers: several chats run at once and each shows its own.
    subagents: getSubagentEntriesFor(config.sessionName || 'default'),
    vmStatus: checkVmReadiness(),
    coworkProjects: listGlobalCoworkProjects(),
    coworkProjectId: config.coworkProjectId,
    connectedDirs: mode === 'cowork' ? getCoworkConnectedDirs() : (config.connectedDirs ?? []),
    coworkWorkspaceFolder: getCoworkWorkspaceFolder(),
    codeWorkspaceFolder: getCodeWorkspaceFolder(),
    designWorkspaceFolder: getDesignWorkspaceFolder(),
    diagramWorkspaceFolder: getDiagramWorkspaceFolder(),
    deliverables: listDeliverables(workspaceDir),
    schedules: listGlobalSchedules(),
    permissionMode: config.permissionMode ?? getCoworkPermissionMode(),
    workspaceFiles: workspaceFilesForMode(mode),
    contextFiles: mergeContextFiles(
      extractContextFiles(messages, mode === 'cowork' ? [workspaceDir, ...coworkWorkspaceRoots()] : [workspaceDir]),
      workspaceContextFiles(mode),
    ),
    // A booted chat keeps its task list in its own scope; the process-wide list is the fallback.
    todos: agent.scope ? [...agent.scope.todos] : getSessionTodos(),
    usage: sessionUsage(config.sessionName),
    budgetPause: budgetPause(config.sessionName),
    wakeUp: pendingWakeUp(config.sessionName || 'default'),
    skills: listSkillsForState(workspaceDir, config, agent),
    designDocument: mode === 'design' ? loadDesignDocument(config, sessionRoot) : null,
    diagramDocument: mode === 'diagram' ? loadDiagramDocument(config, sessionRoot) : null,
    viewingScheduleRun,
  };
}

