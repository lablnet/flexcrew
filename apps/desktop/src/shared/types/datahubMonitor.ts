/** Terminal status is published after record comparison and persistence both complete. */
export interface DataHubMonitorCompletion {
  status: 'success' | 'error' | 'cancelled';
  message: string;
  qualityWarning?: boolean;
  rowCount?: number;
  durationMs?: number;
  counts?: { added: number; removed: number; updated: number };
  datasetId?: string;
  runId?: string;
}
