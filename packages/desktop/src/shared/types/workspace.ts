import type { PermissionMode } from '@agentbuild/core/types/agent.js';
import type { CoworkProject } from '@agentbuild/core/types/cowork.js';
import type { ScheduledTask } from '@agentbuild/core/types/schedule.js';

export interface WorkspaceFile {
  name: string;
  path: string;
  type: string;
  isDirectory: boolean;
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
}

/** Left-sidebar navigation within Cowork (main content area). */
export type CoworkNavView = 'chat' | 'projects' | 'schedule';

export type ProjectSort = 'updated' | 'name' | 'created';