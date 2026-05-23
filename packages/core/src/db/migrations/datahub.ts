import type { Migration } from '../migrator.js';
import { v1InitialDatahubSchema } from './datahub/001_initial_datahub_schema.js';
import { v2DatahubComparisonsAndTriggers } from './datahub/002_datahub_comparisons_and_triggers.js';

export * from './datahub/001_initial_datahub_schema.js';
export * from './datahub/002_datahub_comparisons_and_triggers.js';

export const datahubMigrations: Migration[] = [
  v1InitialDatahubSchema,
  v2DatahubComparisonsAndTriggers,
];
