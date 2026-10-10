import { pendingWakeUp } from '@flexcrew/core/services/agent/wakeUps.js';
import { sessionRuntimes, todayUsage } from './sessionRuntimes.js';
import { ZERO_USAGE, describeBudgetBreach } from '@flexcrew/core/services/budget/usageBudget.js';
import type { BranchStore } from '@flexcrew/core/services/session/conversationBranches.js';
import { listWorkspaceArtifacts } from '@flexcrew/core/services/skills/SkillArtifacts.js';
import { skillInfoForRole } from '@flexcrew/core/services/skills/SkillAccess.js';
import * as path from 'node:path';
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
    contextFiles: mergeContextFiles(extractContextFiles(messages), workspaceContextFiles(mode)),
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

