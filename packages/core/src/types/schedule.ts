import type { PermissionMode } from './agent.js';

/** Schedule recurrence preset. */
export type ScheduleFrequency = 'manual' | 'hourly' | 'daily' | 'weekdays' | 'weekly' | 'custom';

/** How the schedule was created. */
export type ScheduleCreatedWith = 'agent' | 'manual';

/**
 * A locally stored scheduled task definition.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface ScheduledTask {
  id: string;
  name: string;
  description?: string;
  /** Agent instruction / prompt executed on run. */
  prompt: string;
  frequency: ScheduleFrequency;
  cron: string;
  agentMode: 'build' | 'cowork' | 'chat';
  enabled: boolean;
  createdAt: string;
  updatedAt?: string;
  coworkProjectId?: string;
  workDir?: string;
  permissionMode?: PermissionMode;
  createdWith?: ScheduleCreatedWith;
  /** ISO timestamp of the most recent execution attempt. */
  lastRunAt?: string;
  lastRunStatus?: 'success' | 'error' | 'running' | 'skipped';
  /** Short excerpt of the last assistant response or error message. */
  lastRunSummary?: string;
  lastRunDurationMs?: number;
}

/** A single execution of a scheduled task. */
export interface ScheduleRun {
  id: string;
  scheduleId: string;
  startedAt: string;
  finishedAt?: string;
  status: 'success' | 'error' | 'running' | 'skipped';
  /** User/agent prompt sent for this run. */
  prompt: string;
  output?: string;
  error?: string;
  durationMs?: number;
  /** Cowork session where this run was recorded. */
  sessionName?: string;
}