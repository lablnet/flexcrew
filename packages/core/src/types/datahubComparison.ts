export type ComparisonKind = 'added' | 'removed' | 'updated';
export interface RunComparisonInput {
  datasetId: string;
  beforeRunId: string;
  afterRunId: string;
  keyField: string;
  offset?: number;
  kind?: ComparisonKind;
}
export interface ChangedRecord {
  key: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  changedFields: string[];
}
export interface RunComparisonResult {
  comparisonId: string;
  cacheHit: boolean;
  counts: Record<ComparisonKind, number>;
  beforeCount: number;
  afterCount: number;
  kind: ComparisonKind;
  offset: number;
  limit: number;
  added: Record<string, unknown>[];
  removed: Record<string, unknown>[];
  updated: ChangedRecord[];
}
export interface ComparisonProgress {
  phase: 'reading' | 'comparing' | 'saving';
  processed: number;
  total: number;
}
export interface ExportComparisonOptions {
  datasetId: string;
  beforeRunId: string;
  afterRunId: string;
  keyField: string;
  format: 'xlsx' | 'csv' | 'tsv' | 'json';
  kind?: ComparisonKind | 'all';
  outputDir?: string;
}
