import { getFlexCrewEnv } from '../config/env.js';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ProjectStoreMeta } from '../types/project.js';
import { readJsonFile, writeJsonFile } from '../services/workspace/jsonFileStore.js';

export type { ProjectStoreMeta } from '../types/project.js';

/** Prefer the new directory; keep existing installations in place without moving live data. */
function preferredDirectory(root: string): string {
  const current = path.join(root, '.flexcrew');
  const legacy = path.join(root, '.agentbuild');
  return !fs.existsSync(current) && fs.existsSync(legacy) ? legacy : current;
}

/** Global FlexCrew home (default: ~/.flexcrew). Override with FLEXCREW_HOME. */
export function getFlexCrewHome(): string {
  const fromEnv = getFlexCrewEnv('HOME')?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  return preferredDirectory(os.homedir());
}

/** Stable per-project folder name under ~/.flexcrew/projects/<slug>/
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
  const existing = readJsonFile<Partial<ProjectStoreMeta>>(metaPath, {});

  const meta: ProjectStoreMeta = {
    projectRoot: resolved,
    slug,
    displayName: path.basename(resolved) || slug,
    createdAt: existing.createdAt || now,
    updatedAt: now,
  };

  writeJsonFile(metaPath, meta);
}

/**
 * Per-project runtime store: ~/.flexcrew/projects/<slug>/
 * Sessions, graph checkpoints, edit snapshots, permissions, global MCP overrides, etc.
 */
export function getProjectStoreDir(projectRoot: string): string {
  const resolved = path.resolve(projectRoot);
  const slug = getProjectSlug(resolved);
  const storeDir = path.join(getFlexCrewHome(), 'projects', slug);

  fs.mkdirSync(storeDir, { recursive: true });
  writeProjectMeta(storeDir, resolved, slug);

  return storeDir;
}

/** Project-local config folder: <project>/.flexcrew/ (skills, plugins, hooks, mcp.json) */
export function getProjectFlexCrewDir(projectRoot: string): string {
  const dir = preferredDirectory(path.resolve(projectRoot));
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

/** Per-project SQLite database: ~/.flexcrew/projects/<slug>/flexcrew.db */
export function getFlexCrewDbPath(projectRoot: string): string {
  const store = getProjectStoreDir(projectRoot);
  const current = path.join(store, 'flexcrew.db');
  const legacy = path.join(store, 'agentbuild.db');
  return !fs.existsSync(current) && fs.existsSync(legacy) ? legacy : current;
}

/** Design canvas documents per session (same store root as sessions). */
export function getDesignsDir(sessionStoreRoot: string): string {
  const dir = path.join(getProjectStoreDir(sessionStoreRoot), 'designs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Diagram workbooks per session (same store root as sessions). */
export function getDiagramsDir(sessionStoreRoot: string): string {
  const dir = path.join(getProjectStoreDir(sessionStoreRoot), 'diagrams');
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

/** User/global MCP config: ~/.flexcrew/projects/<slug>/mcp.json */
export function getMcpConfigPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'mcp.json');
}

/** Project-local MCP config: <project>/.flexcrew/mcp.json (commit-friendly, merged with global) */
export function getLocalMcpConfigPath(projectRoot: string): string {
  return path.join(getProjectFlexCrewDir(projectRoot), 'mcp.json');
}

export function getSkillsDir(projectRoot: string): string {
  const dir = path.join(getProjectFlexCrewDir(projectRoot), 'skills');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getHooksDir(projectRoot: string): string {
  const dir = path.join(getProjectFlexCrewDir(projectRoot), 'hooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Global user hooks directory: ~/.flexcrew/hooks/ */
export function getGlobalHooksDir(): string {
  const dir = path.join(getFlexCrewHome(), 'hooks');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function getPluginsDir(projectRoot: string): string {
  const dir = path.join(getProjectFlexCrewDir(projectRoot), 'plugins');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** Global user plugins directory: ~/.flexcrew/plugins/ */
export function getGlobalPluginsDir(): string {
  const dir = path.join(getFlexCrewHome(), 'plugins');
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
  return path.join(getFlexCrewHome(), 'background-tasks.json');
}

export function getLlmDebugLogPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'llm_debug.json');
}

export function getExportsDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'exports');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** User message attachments: ~/.flexcrew/attachments/<store-key>/<session>/ */
export function getAttachmentsRoot(): string {
  const dir = path.join(getFlexCrewHome(), 'attachments');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** VM storage paths shared across CLI and Desktop: ~/.flexcrew/vm/ */
export function getVmStoragePaths(): { root: string; bin: string; images: string } {
  const root = path.join(getFlexCrewHome(), 'vm');
  const bin = path.join(root, 'bin');
  const images = path.join(root, 'images');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(images, { recursive: true });
  return { root, bin, images };
}

/** List project stores registered under ~/.flexcrew/projects/ */
export function listProjectStores(): ProjectStoreMeta[] {
  const root = path.join(getFlexCrewHome(), 'projects');
  if (!fs.existsSync(root)) return [];

  const out: ProjectStoreMeta[] = [];
  for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const metaPath = path.join(root, entry.name, 'meta.json');
    const meta = readJsonFile<ProjectStoreMeta | null>(metaPath, null);
    if (meta) {
      out.push(meta);
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}