/**
 * Desktop cron runner: executes enabled scheduled tasks from the project store.
 */
import cron from 'node-cron';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';

type TaskRunner = (task: ScheduledTask) => Promise<void>;

const jobs: cron.ScheduledTask[] = [];

/**
 * Stop all active cron jobs registered by the schedule runner.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function stopScheduleRunner(): void {
  for (const j of jobs) j.stop();
  jobs.length = 0;
}

/**
 * Start cron jobs for all enabled scheduled tasks in a project.
 *
 * @param projectRoot Project root directory
 * @param runTask Callback invoked when a cron expression fires
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function startScheduleRunner(projectRoot: string, runTask: TaskRunner): void {
  stopScheduleRunner();
  const provider = getStorageProvider(projectRoot);
  const raw = provider.schedules.listSchedules(projectRoot);
  const tasks = (Array.isArray(raw) ? raw : []).filter((t) => t.enabled);

  for (const task of tasks) {
    if (!task.cron || task.frequency === 'manual') continue;
    if (!cron.validate(task.cron)) continue;
    const job = cron.schedule(task.cron, () => {
      void runTask(task);
    });
    jobs.push(job);
  }
}