/**
 * Persistent store for cron-scheduled agent tasks under the project data directory.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../paths/agentbuildPaths.js';

/**
 * A locally stored scheduled task definition.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface ScheduledTask {
  id: string;
  name: string;
  prompt: string;
  cron: string;
  agentMode: 'build' | 'cowork';
  enabled: boolean;
  createdAt: string;
}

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
export function listSchedules(projectRoot: string): ScheduledTask[] {
  const file = schedulesPath(projectRoot);
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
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