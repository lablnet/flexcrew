/**
 * Persistent store for cron-scheduled agent tasks.
 * Primary storage: SQLite (agentbuild.db). Falls back to schedules.json.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../../paths/agentbuildPaths.js';
import { ScheduledTask } from '../../types/schedule.js';
import { getProjectDatabase } from '../session/projectDatabase.js';
import { ensureProjectDataMigrated } from '../session/sessionMigrator.js';
import {
  deleteScheduleSqlite,
  listSchedulesSqlite,
  normalizeTask,
  saveScheduleSqlite,
  updateScheduleRunMetaSqlite,
} from './scheduleSqlite.js';

export type { ScheduledTask } from '../../types/schedule.js';
export { normalizeTask } from './scheduleSqlite.js';

function schedulesPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'schedules.json');
}

function listSchedulesLegacy(projectRoot: string): ScheduledTask[] {
  const file = schedulesPath(projectRoot);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<ScheduledTask>[];
    return raw.map(normalizeTask);
  } catch {
    return [];
  }
}

function saveScheduleLegacy(projectRoot: string, task: ScheduledTask): void {
  const file = schedulesPath(projectRoot);
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const all = listSchedulesLegacy(projectRoot).filter((t) => t.id !== task.id);
  all.push(task);
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
}

function deleteScheduleLegacy(projectRoot: string, id: string): boolean {
  const all = listSchedulesLegacy(projectRoot);
  const next = all.filter((t) => t.id !== id);
  if (next.length === all.length) return false;
  fs.writeFileSync(schedulesPath(projectRoot), JSON.stringify(next, null, 2));
  return true;
}

/**
 * List all scheduled tasks for a project.
 */
export function listSchedules(projectRoot: string): ScheduledTask[] {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return listSchedulesSqlite(db);
  return listSchedulesLegacy(projectRoot);
}

/**
 * Save or update a scheduled task for a project.
 */
export function saveSchedule(projectRoot: string, task: ScheduledTask): void {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) {
    saveScheduleSqlite(db, task);
    return;
  }
  saveScheduleLegacy(projectRoot, task);
}

/**
 * Delete a scheduled task by id.
 */
export function deleteSchedule(projectRoot: string, id: string): boolean {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return deleteScheduleSqlite(db, id);
  return deleteScheduleLegacy(projectRoot, id);
}

export interface ScheduleRunUpdate {
  lastRunAt: string;
  lastRunStatus: ScheduledTask['lastRunStatus'];
  lastRunSummary?: string;
  lastRunDurationMs?: number;
}

/**
 * Patch last-run metadata on a stored schedule.
 */
export function updateScheduleRun(
  projectRoot: string,
  id: string,
  run: ScheduleRunUpdate
): ScheduledTask | null {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return updateScheduleRunMetaSqlite(db, id, run);

  const all = listSchedulesLegacy(projectRoot);
  const idx = all.findIndex((t) => t.id === id);
  if (idx < 0) return null;
  const updated: ScheduledTask = {
    ...all[idx]!,
    ...run,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updated;
  fs.writeFileSync(schedulesPath(projectRoot), JSON.stringify(all, null, 2));
  return updated;
}