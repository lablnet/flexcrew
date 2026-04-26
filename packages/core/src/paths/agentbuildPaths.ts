import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ProjectStoreMeta } from '../types/project.js';

export type { ProjectStoreMeta } from '../types/project.js';

/** Global AgentBuild home (default: ~/.agentbuild). Override with AGENTBUILD_HOME. */
export function getAgentbuildHome(): string {
  const fromEnv = process.env.AGENTBUILD_HOME?.trim();
  return fromEnv ? path.resolve(fromEnv) : path.join(os.homedir(), '.agentbuild');
}

/** Stable per-project folder name under ~/.agentbuild/projects/<slug>/
 * 
 * @param projectRoot - Project root
 * 
 * @returns Stable per-project folder name
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
*/
export function getProjectSlug(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  const base = path.basename(resolved) || 'project';
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^-+|-+$/g, '') || 'project';
  const hash = crypto.createHash('sha256').update(resolved).digest('hex').slice(0, 8);
  return `${safe}-${hash}`;
}

/**
 * Write project metadata
 * 
 * @param storeDir - Store directory
 * @param projectRoot - Project root
 * @param slug - Project slug
 * @returns void
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
*/
function writeProjectMeta(storeDir: string, projectRoot: string, slug: string): void {
  const metaPath = path.join(storeDir, 'meta.json');
  const resolved = path.resolve(projectRoot);
  const now = new Date().toISOString();
  let existing: Partial<ProjectStoreMeta> = {};

  if (fs.existsSync(metaPath)) {
    try {
      existing = JSON.parse(fs.readFileSync(metaPath, { encoding: 'utf-8' }));
    } catch {
      existing = {};
    }
  }

  const meta: ProjectStoreMeta = {
    projectRoot: resolved,
    slug,
    displayName: path.basename(resolved) || slug,
    createdAt: existing.createdAt || now,
    updatedAt: now,
  };

  fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2) + '\n', { encoding: 'utf-8' });
}

/**
 * Per-project runtime store: ~/.agentbuild/projects/<slug>/
 * Sessions, graph checkpoints, edit snapshots, permissions, global MCP overrides, etc.
 */
export function getProjectStoreDir(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  const slug = getProjectSlug(resolved);
  const storeDir = path.join(getAgentbuildHome(), 'projects', slug);

  fs.mkdirSync(storeDir, { recursive: true });
  writeProjectMeta(storeDir, resolved, slug);

  return storeDir;
}

/** Project-local config folder: <project>/.agentbuild/ (skills, plugins, hooks, mcp.json) */
export function getProjectAgentbuildDir(projectRoot: string): string {
  const dir = path.join(path.resolve(projectRoot), '.agentbuild');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Get sessions directory
 * 
 * @param projectRoot - Project root
 * 
 * @returns Sessions directory
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
*/
export function getSessionsDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Per-project SQLite database: ~/.agentbuild/projects/<slug>/agentbuild.db */
export function getAgentbuildDbPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'agentbuild.db');
}

/** Design canvas documents per session (same store root as sessions). */
export function getDesignsDir(sessionStoreRoot: string): string {
  const dir = path.join(getProjectStoreDir(sessionStoreRoot), 'designs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Get langgraph directory
 * 
 * @param projectRoot - Project root
 * 
 * @returns Langgraph directory
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
*/
export function getLanggraphDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'langgraph');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getEditCheckpointsDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'checkpoints');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPermissionsPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'permissions.json');
}

/** User/global MCP config: ~/.agentbuild/projects/<slug>/mcp.json */
export function getMcpConfigPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'mcp.json');
}

/** Project-local MCP config: <project>/.agentbuild/mcp.json (commit-friendly, merged with global) */
export function getLocalMcpConfigPath(projectRoot: string): string {
  return path.join(getProjectAgentbuildDir(projectRoot), 'mcp.json');
}

export function getSkillsDir(projectRoot: string): string {
  const dir = path.join(getProjectAgentbuildDir(projectRoot), 'skills');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getHooksDir(projectRoot: string): string {
  const dir = path.join(getProjectAgentbuildDir(projectRoot), 'hooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPluginsDir(projectRoot: string): string {
  const dir = path.join(getProjectAgentbuildDir(projectRoot), 'plugins');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getTasksDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'tasks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getInputHistoryPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'input_history.json');
}

/** Global index of background tasks, shared across app restarts and workspaces. */
export function getBackgroundTasksFile(): string {
  return path.join(getAgentbuildHome(), 'background-tasks.json');
}

export function getLlmDebugLogPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'llm_debug.json');
}

export function getExportsDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'exports');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** User message attachments: ~/.agentbuild/attachments/<store-key>/<session>/ */
export function getAttachmentsRoot(): string {
  const dir = path.join(getAgentbuildHome(), 'attachments');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** List project stores registered under ~/.agentbuild/projects/ */
export function listProjectStores(): ProjectStoreMeta[] {
  const root = path.join(getAgentbuildHome(), 'projects');
  if (!fs.existsSync(root)) return [];

  const out: ProjectStoreMeta[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const metaPath = path.join(root, entry.name, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;
    try {
      out.push(JSON.parse(fs.readFileSync(metaPath, { encoding: 'utf-8' })) as ProjectStoreMeta);
    } catch {
      // skip corrupt meta
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}