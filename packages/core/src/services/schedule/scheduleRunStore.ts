/**
 * Per-schedule execution history (multiple runs per task).
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../../paths/agentbuildPaths.js';
import type { ScheduleRun } from '../../types/schedule.js';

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

export function listScheduleRuns(projectRoot: string, scheduleId: string): ScheduleRun[] {
  const file = runsPath(projectRoot, scheduleId);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as ScheduleRun[];
    return [...raw].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  } catch {
    return [];
  }
}

export function appendScheduleRun(projectRoot: string, run: ScheduleRun): ScheduleRun {
  const all = listScheduleRuns(projectRoot, run.scheduleId);
  all.unshift(run);
  fs.writeFileSync(runsPath(projectRoot, run.scheduleId), JSON.stringify(all, null, 2) + '\n', 'utf-8');
  return run;
}

export function updateScheduleRunRecord(
  projectRoot: string,
  scheduleId: string,
  runId: string,
  patch: Partial<ScheduleRun>
): ScheduleRun | null {
  const all = listScheduleRuns(projectRoot, scheduleId);
  const idx = all.findIndex((r) => r.id === runId);
  if (idx < 0) return null;
  const updated: ScheduleRun = { ...all[idx]!, ...patch };
  all[idx] = updated;
  fs.writeFileSync(runsPath(projectRoot, scheduleId), JSON.stringify(all, null, 2) + '\n', 'utf-8');
  return updated;
}

export function findScheduleRun(
  projectRoot: string,
  scheduleId: string,
  runId: string
): ScheduleRun | null {
  return listScheduleRuns(projectRoot, scheduleId).find((r) => r.id === runId) ?? null;
}