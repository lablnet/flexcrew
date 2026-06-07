/**
 * Global desktop store for Cowork projects and schedules.
 * Lives under ~/.flexcrew/desktop/app — independent of the active workspace folder.
 */
import * as path from 'path';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { getCoworkWorkspaceFolder } from '@flexcrew/core/services/workspace/coworkWorkspace.js';
import { getCodeWorkspaceFolder } from '@flexcrew/core/services/workspace/codeWorkspace.js';
import { getDesktopAppRoot } from './desktopPaths.js';

let migrated = false;

/** Canonical root for global desktop metadata (projects, schedules, sessions). */
export function getDesktopGlobalRoot(): string {
  return getDesktopAppRoot();
}

function legacyDataRoots(): string[] {
  const global = path.resolve(getDesktopGlobalRoot());
  const roots = new Set<string>();
  const cowork = getCoworkWorkspaceFolder();
  const code = getCodeWorkspaceFolder();
  if (cowork) roots.add(path.resolve(cowork));
  if (code) roots.add(path.resolve(code));
  return [...roots].filter((r) => r !== global);
}

function migrateScheduleRuns(fromRoot: string, scheduleId: string, globalRoot: string): void {
  const fromProvider = getStorageProvider(fromRoot);
  const globalProvider = getStorageProvider(globalRoot);
  const legacyRunsList = fromProvider.schedules.listRuns(scheduleId, fromRoot);
  const legacyRuns = Array.isArray(legacyRunsList) ? legacyRunsList : [];
  if (legacyRuns.length === 0) return;
  const globalRunsList = globalProvider.schedules.listRuns(scheduleId, globalRoot);
  const globalRuns = Array.isArray(globalRunsList) ? globalRunsList : [];
  const seen = new Set(globalRuns.map((r) => r.id));
  for (const run of legacyRuns) {
    if (!seen.has(run.id)) {
      globalProvider.schedules.appendRun(run, globalRoot);
      seen.add(run.id);
    }
  }
}

/**
 * One-time merge of projects/schedules (and run history) from per-workspace stores into the global desktop store.
 */
export function ensureDesktopGlobalDataMigrated(): void {
  if (migrated) return;
  migrated = true;

  const globalRoot = getDesktopGlobalRoot();
  const globalProvider = getStorageProvider(globalRoot);
  const projects = globalProvider.projects.listProjects(globalRoot);
  const projectIds = new Set((Array.isArray(projects) ? projects : []).map((p) => p.id));
  const schedules = globalProvider.schedules.listSchedules(globalRoot);
  const scheduleIds = new Set((Array.isArray(schedules) ? schedules : []).map((s) => s.id));

  for (const root of legacyDataRoots()) {
    const rootProvider = getStorageProvider(root);
    const rootProjects = rootProvider.projects.listProjects(root);
    for (const project of (Array.isArray(rootProjects) ? rootProjects : [])) {
      if (!projectIds.has(project.id)) {
        globalProvider.projects.saveProject(project, globalRoot);
        projectIds.add(project.id);
      }
    }

    const rootSchedules = rootProvider.schedules.listSchedules(root);
    for (const task of (Array.isArray(rootSchedules) ? rootSchedules : [])) {
      if (!scheduleIds.has(task.id)) {
        globalProvider.schedules.saveSchedule(task, globalRoot);
        scheduleIds.add(task.id);
        migrateScheduleRuns(root, task.id, globalRoot);
      }
    }
  }
}

export function listGlobalCoworkProjects(): CoworkProject[] {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  const res = provider.projects.listProjects(getDesktopGlobalRoot());
  return Array.isArray(res) ? res : [];
}

export function saveGlobalCoworkProject(project: CoworkProject): void {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  provider.projects.saveProject(project, getDesktopGlobalRoot());
}

export function deleteGlobalCoworkProject(projectId: string): boolean {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  return Boolean(provider.projects.deleteProject(projectId, getDesktopGlobalRoot()));
}

export function setGlobalLastCoworkProjectId(projectId: string): void {
  const provider = getStorageProvider(getDesktopGlobalRoot());
  provider.projects.setLastProjectId?.(projectId, getDesktopGlobalRoot());
}

export function getGlobalLastCoworkProjectId(): string | null {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  const res = provider.projects.getLastProjectId?.(getDesktopGlobalRoot());
  return typeof res === 'string' ? res : null;
}

export function listGlobalSchedules(): ScheduledTask[] {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  const list = provider.schedules.listSchedules(getDesktopGlobalRoot());
  const items = Array.isArray(list) ? list : [];
  return items.sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
}

export function saveGlobalSchedule(task: ScheduledTask): void {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  provider.schedules.saveSchedule(task, getDesktopGlobalRoot());
}

export function deleteGlobalSchedule(taskId: string): boolean {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  return Boolean(provider.schedules.deleteSchedule(taskId, getDesktopGlobalRoot()));
}

export function findGlobalScheduleById(taskId: string): ScheduledTask | null {
  ensureDesktopGlobalDataMigrated();
  const provider = getStorageProvider(getDesktopGlobalRoot());
  const item = provider.schedules.getSchedule(taskId, getDesktopGlobalRoot());
  if (item && !(item instanceof Promise)) return item;
  const list = provider.schedules.listSchedules(getDesktopGlobalRoot());
  return (Array.isArray(list) ? list : []).find((t) => t.id === taskId) ?? null;
}

export function globalScheduleStoreRoot(): string {
  return getDesktopGlobalRoot();
}