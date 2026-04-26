/**
 * Per-schedule execution history (multiple runs per task).
 * Primary storage: SQLite (agentbuild.db). Falls back to schedule-runs/*.json.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../../paths/agentbuildPaths.js';
import type { ScheduleRun } from '../../types/schedule.js';
import { getProjectDatabase } from '../session/projectDatabase.js';
import { ensureProjectDataMigrated } from '../session/sessionMigrator.js';
import {
  appendScheduleRunSqlite,
  findScheduleRunSqlite,
  listScheduleRunsSqlite,
  updateScheduleRunRecordSqlite,
} from './scheduleSqlite.js';

export type { ScheduleRun } from '../../types/schedule.js';

function runsDir(projectRoot: string): string {
  const dir = path.join(getProjectStoreDir(projectRoot), 'schedule-runs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function runsPath(projectRoot: string, scheduleId: string): string {
  const safe = scheduleId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(runsDir(projectRoot), `${safe}.json`);
}

function listScheduleRunsLegacy(projectRoot: string, scheduleId: string): ScheduleRun[] {
  const file = runsPath(projectRoot, scheduleId);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as ScheduleRun[];
    return [...raw].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  } catch {
    return [];
  }
}

function writeRunsLegacy(projectRoot: string, scheduleId: string, runs: ScheduleRun[]): void {
  fs.writeFileSync(runsPath(projectRoot, scheduleId), JSON.stringify(runs, null, 2) + '\n', 'utf-8');
}

export function listScheduleRuns(projectRoot: string, scheduleId: string): ScheduleRun[] {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return listScheduleRunsSqlite(db, scheduleId);
  return listScheduleRunsLegacy(projectRoot, scheduleId);
}

export function appendScheduleRun(projectRoot: string, run: ScheduleRun): ScheduleRun {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return appendScheduleRunSqlite(db, run);

  const all = listScheduleRunsLegacy(projectRoot, run.scheduleId);
  all.unshift(run);
  writeRunsLegacy(projectRoot, run.scheduleId, all);
  return run;
}

export function updateScheduleRunRecord(
  projectRoot: string,
  scheduleId: string,
  runId: string,
  patch: Partial<ScheduleRun>
): ScheduleRun | null {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return updateScheduleRunRecordSqlite(db, scheduleId, runId, patch);

  const all = listScheduleRunsLegacy(projectRoot, scheduleId);
  const idx = all.findIndex((r) => r.id === runId);
  if (idx < 0) return null;
  const updated: ScheduleRun = { ...all[idx]!, ...patch };
  all[idx] = updated;
  writeRunsLegacy(projectRoot, scheduleId, all);
  return updated;
}

export function findScheduleRun(
  projectRoot: string,
  scheduleId: string,
  runId: string
): ScheduleRun | null {
  ensureProjectDataMigrated(projectRoot);
  const db = getProjectDatabase(projectRoot);
  if (db) return findScheduleRunSqlite(db, scheduleId, runId);
  return listScheduleRunsLegacy(projectRoot, scheduleId).find((r) => r.id === runId) ?? null;
}