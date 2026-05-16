import type { QualityRules, QualityReport } from './datahubQuality.js';
import type { TemplateTransforms } from './datahubTransforms.js';
import { z } from 'zod';

/**
 * Authentic StepWright step actions, object types, and step contracts.
 * Standard actions match the StepWright contract; follow is a DataHub desktop-native extension.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export const StepWrightActionEnum = z.enum([
  'navigate',
  'click',
  'input',
  'data',
  'scroll',
  'wait',
  'eventBaseDownload',
  'custom',
  'foreach',
  'follow', // DataHub native extension: visit a previously extracted link column.
]);
export type StepWrightAction = z.infer<typeof StepWrightActionEnum>;

export const StepWrightObjectTypeEnum = z.enum(['id', 'class', 'xpath', 'css', 'tag', 'name']);
export type StepWrightObjectType = z.infer<typeof StepWrightObjectTypeEnum>;

const StepWrightBaseStepSchema = z.object({
  id: z.string(),
  action: StepWrightActionEnum,
  object_type: StepWrightObjectTypeEnum.optional(),
  object: z.string().optional(),
  value: z.string().optional(),
  key: z.string().optional(),
  data_type: z.enum(['text', 'attribute', 'html', 'href', 'src', 'value', 'default']).optional(),
  attribute_name: z.string().optional(),
  wait: z.number().optional(),
  timeout: z.number().optional(),
  index_key: z.string().optional(),
});
export type StepWrightStep = z.infer<typeof StepWrightBaseStepSchema> & {
  subSteps?: StepWrightStep[];
};
export const StepWrightStepSchema: z.ZodType<StepWrightStep> = StepWrightBaseStepSchema.extend({
  subSteps: z.lazy(() => z.array(StepWrightStepSchema)).optional(),
}).strict();

export const PaginationConfigSchema = z.object({
  strategy: z.enum(['next', 'scroll', 'none']).default('none'),
  nextButton: z
    .object({
      object_type: StepWrightObjectTypeEnum,
      object: z.string(),
      wait: z.number().optional(),
    })
    .optional(),
  scroll: z
    .object({ offset: z.number().optional(), delay: z.number().optional() })
    .strict()
    .optional(),
  scrollSteps: z.number().optional(),
  scrollDelay: z.number().optional(),
  maxPages: z.number().default(5),
});
export type PaginationConfig = z.infer<typeof PaginationConfigSchema>;

export const TabTemplateSchema = z
  .object({
    tab: z.string(),
    initSteps: z.array(StepWrightStepSchema).default([]),
    perPageSteps: z.array(StepWrightStepSchema).default([]),
    pagination: PaginationConfigSchema.optional(),
    steps: z.array(StepWrightStepSchema).optional(),
  })
  .strict();
export type TabTemplate = z.infer<typeof TabTemplateSchema>;

/**
 * DataHub Extraction Template definition stored in SQLite/Postgres.
 */
export interface ExtractionTemplate {
  qualityRules?: QualityRules;
  transforms?: TemplateTransforms;
  pendingReviewCount?: number;
  id: string;
  name: string;
  description?: string;
  sourceUrl: string;
  templates: TabTemplate[];
  schema: Record<string, 'string' | 'number' | 'boolean' | 'date'>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Dataset entities and storage schemas.
 */
export interface Dataset {
  latestRun?: DatasetRun;
  id: string;
  name: string;
  description?: string;
  templateId?: string;
  sourceUrl?: string;
  schema: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

export interface DatasetRun {
  qualityReport?: QualityReport;
  id: string;
  datasetId: string;
  templateId?: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | 'timed_out';
  templateVersion?: number;
  rowCount: number;
  durationMs?: number;
  summary?: string;
  error?: string;
  createdAt: string;
  completedAt?: string;
}

export interface DatasetItem {
  id: string;
  datasetId: string;
  runId: string;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface DatasetDiffResult {
  datasetId: string;
  runA: string;
  runB: string;
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  added: Array<Record<string, unknown>>;
  removed: Array<Record<string, unknown>>;
  modified: Array<{
    key: string;
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    changes: Record<string, { from: unknown; to: unknown }>;
  }>;
  summary: string[];
}

export type ExportFormat = 'xlsx' | 'csv' | 'tsv' | 'json';

export interface DataHubRunResult {
  qualityReport?: QualityReport;
  status: 'completed';
  datasetId: string;
  runId: string;
  templateId: string;
  rowCount: number;
  durationMs: number;
  summary: string;
}
export interface DataHubDatasetView {
  dataset: Dataset;
  runs: DatasetRun[];
  runId?: string;
  rows: Array<Record<string, unknown>>;
  offset: number;
  limit: number;
  total: number;
}

export interface TemplateVersion {
  id: string;
  templateId: string;
  version: number;
  template: ExtractionTemplate;
  createdAt: string;
  reason: string;
}
export interface TemplateReview {
  id: string;
  templateId: string;
  baseRevision: string;
  candidate: ExtractionTemplate;
  records: Array<Record<string, unknown>>;
  rowCount: number;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: string;
}
export interface TemplateHistory {
  current: ExtractionTemplate;
  versions: TemplateVersion[];
  reviews: TemplateReview[];
}
