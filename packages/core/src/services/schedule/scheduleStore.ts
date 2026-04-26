/**
 * Persistent store for cron-scheduled agent tasks under the project data directory.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../../paths/agentbuildPaths.js';
import { ScheduledTask } from '../../types/schedule.js';

export type { ScheduledTask } from '../../types/schedule.js';

function schedulesPath(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'schedules.json');
}

/**
 * List all scheduled tasks for a project.
 *
 * @param projectRoot Project root directory
 * @returns Scheduled tasks (empty if none or unreadable)
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
function normalizeTask(raw: Partial<ScheduledTask>): ScheduledTask {
  const now = new Date().toISOString();
  return {
    id: raw.id ?? `sched-${Date.now()}`,
    name: raw.name ?? 'Untitled',
    description: raw.description,
    prompt: raw.prompt ?? '',
    frequency: raw.frequency ?? (raw.cron ? 'custom' : 'manual'),
    cron: raw.cron ?? '',
    agentMode: raw.agentMode ?? 'cowork',
    enabled: raw.enabled ?? Boolean(raw.cron),
    createdAt: raw.createdAt ?? now,
    updatedAt: raw.updatedAt,
    coworkProjectId: raw.coworkProjectId,
    workDir: raw.workDir,
    permissionMode: raw.permissionMode,
    createdWith: raw.createdWith,
    lastRunAt: raw.lastRunAt,
    lastRunStatus: raw.lastRunStatus,
    lastRunSummary: raw.lastRunSummary,
    lastRunDurationMs: raw.lastRunDurationMs,
  };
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
  const all = listSchedules(projectRoot);
  const idx = all.findIndex((t) => t.id === id);
  if (idx < 0) return null;
  const updated: ScheduledTask = {
    ...all[idx]!,
    ...run,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updated;
  const file = schedulesPath(projectRoot);
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
  return updated;
}

export function listSchedules(projectRoot: string): ScheduledTask[] {
  const file = schedulesPath(projectRoot);
  if (!fs.existsSync(file)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8')) as Partial<ScheduledTask>[];
    return raw.map(normalizeTask);
  } catch {
    return [];
  }
}

/**
 * Save or update a scheduled task for a project.
 *
 * @param projectRoot Project root directory
 * @param task Task to persist
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function saveSchedule(projectRoot: string, task: ScheduledTask): void {
  const file = schedulesPath(projectRoot);
  const dir = path.dirname(file);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const all = listSchedules(projectRoot).filter((t) => t.id !== task.id);
  all.push(task);
  fs.writeFileSync(file, JSON.stringify(all, null, 2));
}

/**
 * Delete a scheduled task by id.
 *
 * @param projectRoot Project root directory
 * @param id Task identifier
 * @returns True if a task was removed
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function deleteSchedule(projectRoot: string, id: string): boolean {
  const all = listSchedules(projectRoot);
  const next = all.filter((t) => t.id !== id);
  if (next.length === all.length) return false;
  fs.writeFileSync(schedulesPath(projectRoot), JSON.stringify(next, null, 2));
  return true;
}