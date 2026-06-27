import type { Migration } from '../migrator.js';
import { v1InitialProjectSchema } from './project/001_initial_project_schema.js';
import { v2SchedulesAndRuns } from './project/002_schedules_and_runs.js';
import { v3SessionTitles } from './project/003_session_titles.js';
import { v4SessionPinArchive } from './project/004_session_pin_archive.js';
import { v5SessionBranches } from './project/005_session_branches.js';

export * from './project/001_initial_project_schema.js';
export * from './project/002_schedules_and_runs.js';
export * from './project/003_session_titles.js';
export * from './project/004_session_pin_archive.js';
export * from './project/005_session_branches.js';

export const projectMigrations: Migration[] = [
  v1InitialProjectSchema,
  v2SchedulesAndRuns,
  v3SessionTitles,
  v4SessionPinArchive,
  v5SessionBranches,
];
