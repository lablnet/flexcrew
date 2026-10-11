import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';

export interface WorkspaceFile {
  name: string;
  path: string;
  type: string;
  isDirectory: boolean;
  /** Absolute root directory this entry belongs to (cowork multi-folder). */
  rootDir?: string;
}

export interface ContextFile {
  name: string;
  path: string;
  type: string;
}

export type CoworkProjectInput = Pick<
  CoworkProject,
  'id' | 'name' | 'description' | 'instructions' | 'workDir' | 'source' | 'pinned'
>;

export interface ScheduleInput {
  id?: string;
  name: string;
  description?: string;
  prompt: string;
  frequency: ScheduledTask['frequency'];
  customCron?: string;
  coworkProjectId?: string;
  workDir?: string;
  permissionMode?: PermissionMode;
  createdWith?: ScheduledTask['createdWith'];
  enabled?: boolean;
  /** Triggered-run options (own worktree, draft pull request, event trigger, time limit); validated by the host. */
  automation?: unknown;
}

/** Main content area view (tabs + dedicated management pages). */
export type MainView =
  | 'chat'
  | 'cowork'
  | 'code'
  | 'server'
  | 'design'
  | 'diagram'
  | 'datahub'
  | 'finance'
  | 'projects'
  | 'schedule';

/** @deprecated Use MainView */
export type CoworkNavView = 'chat' | 'projects' | 'schedule';

export type ProjectSort = 'updated' | 'name' | 'created';

/** Outcome of the design -> code handoff (`design:handoff-to-code`). */
export type DesignHandoffResult =
  | { status: 'cancelled' }
  | { status: 'started'; folder: string; handoffDir: string };
