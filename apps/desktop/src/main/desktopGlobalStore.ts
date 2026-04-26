/**
 * Global desktop store for Cowork projects and schedules.
 * Lives under ~/.agentbuild/desktop/app — independent of the active workspace folder.
 */
import * as path from 'path';
import {
  listCoworkProjects,
  saveCoworkProject,
  deleteCoworkProject,
  setLastCoworkProjectId,
  getLastCoworkProjectId,
} from '@agentbuild/core/services/cowork/coworkProjectStore.js';
import {
  listSchedules,
  saveSchedule,
  deleteSchedule,
} from '@agentbuild/core/services/schedule/scheduleStore.js';
import {
  listScheduleRuns,
  appendScheduleRun,
} from '@agentbuild/core/services/schedule/scheduleRunStore.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';
import { getCoworkWorkspaceFolder } from '@agentbuild/core/services/workspace/coworkWorkspace.js';
import { getCodeWorkspaceFolder } from '@agentbuild/core/services/workspace/codeWorkspace.js';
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
  const legacyRuns = listScheduleRuns(fromRoot, scheduleId);
  if (legacyRuns.length === 0) return;
  const globalRuns = listScheduleRuns(globalRoot, scheduleId);
  const seen = new Set(globalRuns.map((r) => r.id));
  for (const run of legacyRuns) {
    if (!seen.has(run.id)) {
      appendScheduleRun(globalRoot, run);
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
  const projectIds = new Set(listCoworkProjects(globalRoot).map((p) => p.id));
  const scheduleIds = new Set(listSchedules(globalRoot).map((s) => s.id));

  for (const root of legacyDataRoots()) {
    for (const project of listCoworkProjects(root)) {
      if (!projectIds.has(project.id)) {
        saveCoworkProject(globalRoot, project);
        projectIds.add(project.id);
      }
    }

    for (const task of listSchedules(root)) {
      if (!scheduleIds.has(task.id)) {
        saveSchedule(globalRoot, task);
        scheduleIds.add(task.id);
        migrateScheduleRuns(root, task.id, globalRoot);
      }
    }
  }
}

export function listGlobalCoworkProjects(): CoworkProject[] {
  ensureDesktopGlobalDataMigrated();
  return listCoworkProjects(getDesktopGlobalRoot());
}

export function saveGlobalCoworkProject(project: CoworkProject): void {
  ensureDesktopGlobalDataMigrated();
  saveCoworkProject(getDesktopGlobalRoot(), project);
}

export function deleteGlobalCoworkProject(projectId: string): boolean {
  ensureDesktopGlobalDataMigrated();
  return deleteCoworkProject(getDesktopGlobalRoot(), projectId);
}

export function setGlobalLastCoworkProjectId(projectId: string): void {
  setLastCoworkProjectId(getDesktopGlobalRoot(), projectId);
}

export function getGlobalLastCoworkProjectId(): string | null {
  ensureDesktopGlobalDataMigrated();
  return getLastCoworkProjectId(getDesktopGlobalRoot());
}

export function listGlobalSchedules(): ScheduledTask[] {
  ensureDesktopGlobalDataMigrated();
  return listSchedules(getDesktopGlobalRoot()).sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
}

export function saveGlobalSchedule(task: ScheduledTask): void {
  ensureDesktopGlobalDataMigrated();
  saveSchedule(getDesktopGlobalRoot(), task);
}

export function deleteGlobalSchedule(taskId: string): boolean {
  ensureDesktopGlobalDataMigrated();
  return deleteSchedule(getDesktopGlobalRoot(), taskId);
}

export function findGlobalScheduleById(taskId: string): ScheduledTask | null {
  ensureDesktopGlobalDataMigrated();
  return listSchedules(getDesktopGlobalRoot()).find((t) => t.id === taskId) ?? null;
}

export function globalScheduleStoreRoot(): string {
  return getDesktopGlobalRoot();
}