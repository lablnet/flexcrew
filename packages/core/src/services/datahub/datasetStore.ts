import { DataHubScheduleStore } from './schedules/store.js';
import { mapTemplateRow, mapDatasetRow } from './storeRows.js';
import { inferDatasetSchema } from './schema.js';
import * as fs from 'fs';
import * as path from 'path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { Dataset, DatasetItem, DatasetRun, ExtractionTemplate } from '../../types/datahub.js';
import { openDataHubDatabase, initializeDataHubSchema, type DataHubDatabase } from './database.js';
import { TemplateHistoryStore } from './templateHistory.js';
import { templateFingerprint } from './templateIdentity.js';
import { TableRepository } from '../../db/orm.js';

type TemplateRow = {
  id: string;
  name: string;
  description: string | null;
  source_url: string;
  templates_json: string;
  schema_json: string;
  created_at: string;
  updated_at: string;
  quality_json: string | null;
  transforms_json: string | null;
};

type DatasetRow = {
  id: string;
  name: string;
  description: string | null;
  template_id: string | null;
  source_url: string | null;
  schema_json: string;
  created_at: string;
  updated_at: string;
};

type RunRow = {
  id: string;
  dataset_id: string;
  template_id: string | null;
  status: string;
  row_count: number;
  duration_ms: number | null;
  summary: string | null;
  error: string | null;
  created_at: string;
  completed_at: string | null;
  template_version: number | null;
  quality_report_json: string | null;
};

type ItemRow = {
  id: string;
  dataset_id: string;
  run_id: string;
  data_json: string;
  created_at: string;
};

/**
 * SQLite Persistent Store for DataHub templates, datasets, runs, and items.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export class DatasetStore {
  private connection: DataHubDatabase | null = null;
  private dbPath: string;

  private get templatesRepo(): TableRepository<TemplateRow> {
    return new TableRepository<TemplateRow>(this.db as any, 'datahub_templates');
  }

  private get datasetsRepo(): TableRepository<DatasetRow> {
    return new TableRepository<DatasetRow>(this.db as any, 'datahub_datasets');
  }

  private get runsRepo(): TableRepository<RunRow> {
    return new TableRepository<RunRow>(this.db as any, 'datahub_runs');
  }

  private get itemsRepo(): TableRepository<ItemRow> {
    return new TableRepository<ItemRow>(this.db as any, 'datahub_items');
  }

  /** Open the persistent catalog at an optional test/custom path and initialize its schema. */
  constructor(customPath?: string) {
    this.dbPath = customPath || path.join(getFlexCrewHome(), 'datahub', 'datahub.sqlite');
    fs.mkdirSync(path.dirname(this.dbPath), { recursive: true });
    this.initDatabase();
  }

  /** Initialize the chosen SQLite runtime and fail visibly if storage cannot be opened. */
  private initDatabase(): void {
    try {
      this.connection = openDataHubDatabase(this.dbPath);
      initializeDataHubSchema(this.db);
      this.transaction(() => {
        for (const row of this.db.prepare('SELECT * FROM datahub_templates').all())
          this.templateHistory.record(mapTemplateRow(row), 'Imported existing template');
      });
    } catch (err: any) {
      this.connection?.close();
      this.connection = null;
      throw new Error(`DataHub storage could not open ${this.dbPath}: ${err.message}`, {
        cause: err,
      });
    }
  }

  /** Commit related synchronous repository writes atomically, including nested operations. */
  transaction<T>(operation: () => T): T {
    this.requireDatabase();
    return this.db.transaction(operation)();
  }

  /** Return the owning catalog path to trusted host workers; never accept a renderer-supplied database path. */
  get databasePath(): string {
    this.requireDatabase();
    return this.dbPath;
  }

  /** Release the connection; subsequent reads/writes reject instead of silently succeeding. */
  close(): void {
    this.connection?.close();
    this.connection = null;
  }

  /** Guard repository operations against use after the store has been closed. */
  private requireDatabase(): void {
    if (!this.connection) throw new Error('DataHub storage is closed or unavailable');
  }

  /** Obtain the open connection, rejecting use after close. */
  private get db(): DataHubDatabase {
    this.requireDatabase();
    return this.connection!;
  }

  /** Share immutable version/proposal storage while preserving the store's closed-connection guard. */
  get templateHistory(): TemplateHistoryStore {
    return new TemplateHistoryStore(this.db);
  }

  /** Share scheduled-run storage with the catalog transaction and closed-connection guard. */
  get schedules(): DataHubScheduleStore {
    return new DataHubScheduleStore(this.db);
  }

  // --- Template Methods ---

  /** Insert/update a workflow while returning the canonical ID for equivalent new saves. */
  saveTemplate(template: ExtractionTemplate): ExtractionTemplate {
    this.requireDatabase();
    if (!this.getTemplate(template.id)) {
      const match = this.listTemplates().find(
        (existing) => templateFingerprint(existing) === templateFingerprint(template)
      );
      if (match) return match;
    }
    return this.transaction(() => {
      const previous = this.getTemplate(template.id);
      if (previous) this.templateHistory.record(previous, 'Baseline before update');
      this.templatesRepo.upsert(
        {
          id: template.id,
          name: template.name,
          description: template.description || null,
          source_url: template.sourceUrl,
          templates_json: JSON.stringify(template.templates),
          schema_json: JSON.stringify(template.schema),
          created_at: template.createdAt,
          updated_at: template.updatedAt,
          quality_json: template.qualityRules ? JSON.stringify(template.qualityRules) : null,
          transforms_json: template.transforms ? JSON.stringify(template.transforms) : null,
        },
        'id'
      );
      this.templateHistory.record(template, previous ? 'Approved update' : 'Initial version');
      return template;
    });
  }

  /** Read one exact persisted workflow, including historical duplicate IDs. */
  getTemplate(id: string): ExtractionTemplate | null {
    this.requireDatabase();
    const row = this.templatesRepo.findById(id);
    if (!row) return null;
    return mapTemplateRow(row);
  }

  /** List canonical workflows newest-first while preserving hidden historical IDs for reads. */
  listTemplates(): ExtractionTemplate[] {
    this.requireDatabase();
    const rows = this.templatesRepo.find({ orderBy: 'created_at DESC, rowid DESC' });
    const templates: ExtractionTemplate[] = rows.map(mapTemplateRow);
    // Keep existing IDs readable, but collapse identical historical saves in the catalog.
    const seen = new Set<string>();
    return templates
      .reverse()
      .filter((template) => {
        const fingerprint = templateFingerprint(template);
        if (seen.has(fingerprint)) return false;
        seen.add(fingerprint);
        return true;
      })
      .reverse();
  }

  /** Delete an equivalent-template group atomically, preserving extracted data and run history. */
  deleteTemplate(id: string): void {
    this.transaction(() => {
      const template = this.getTemplate(id);
      if (!template) throw new Error('Template not found.');
      // The catalog groups equivalent historical saves; remove the whole group.
      const ids = this.templatesRepo
        .find()
        .map((row) => row.id)
        .filter(
          (candidate: string) =>
            templateFingerprint(this.getTemplate(candidate)!) === templateFingerprint(template)
        );
      for (const candidate of ids) {
        if (this.schedules.forTemplate(candidate)?.activeToken)
          throw new Error('Cancel the scheduled run before deleting this template.');
        if (
          this.runsRepo.findOne({ template_id: candidate, status: 'running' })
        )
          throw new Error('Wait for the template run to finish before deleting.');
      }
      for (const candidate of ids) {
        this.datasetsRepo.update({ template_id: candidate }, { template_id: null });
        this.runsRepo.update({ template_id: candidate }, { template_id: null });
        const schedule = this.schedules.forTemplate(candidate);
        if (schedule) this.schedules.delete(schedule.id);
        this.templateHistory.delete(candidate);
        this.templatesRepo.deleteById(candidate);
      }
    });
  }

  /** Delete a dataset and its rows/history atomically, refusing active-run deletion. */
  deleteDataset(id: string): void {
    this.transaction(() => {
      if (!this.getDataset(id)) throw new Error('Dataset not found.');
      if (
        this.schedules.list().some((schedule) => schedule.datasetId === id && schedule.activeToken)
      )
        throw new Error('Cancel the scheduled run before deleting this dataset.');
      if (this.getRuns(id).some((run) => run.status === 'running'))
        throw new Error('Wait for the dataset run to finish before deleting.');
      this.schedules.datasetDeleted(id);
      this.itemsRepo.delete({ dataset_id: id });
      this.runsRepo.delete({ dataset_id: id });
      this.datasetsRepo.deleteById(id);
    });
  }

  // --- Dataset Methods ---

  /** Insert/update dataset metadata without changing its run or record history. */
  saveDataset(dataset: Dataset): void {
    this.requireDatabase();
    this.datasetsRepo.upsert(
      {
        id: dataset.id,
        name: dataset.name,
        description: dataset.description || null,
        template_id: dataset.templateId || null,
        source_url: dataset.sourceUrl || null,
        schema_json: JSON.stringify(dataset.schema),
        created_at: dataset.createdAt,
        updated_at: dataset.updatedAt,
      },
      'id'
    );
  }

  /** Read dataset metadata independently of its current/previous run records. */
  getDataset(id: string): Dataset | null {
    this.requireDatabase();
    const row = this.datasetsRepo.findById(id);
    if (!row) return null;
    return mapDatasetRow(row);
  }

  /** List persisted datasets newest-first; enrich summaries separately for catalog consumers. */
  listDatasets(): Dataset[] {
    this.requireDatabase();
    const rows = this.datasetsRepo.find({ orderBy: 'created_at DESC, rowid DESC' });
    return rows.map(mapDatasetRow);
  }

  /** Reuse the oldest dataset linked to the workflow or an equivalent historical save. */
  findDatasetByTemplate(templateId: string): Dataset | null {
    const template = this.getTemplate(templateId);
    return (
      this.listDatasets()
        .filter((dataset) => {
          if (dataset.templateId === templateId) return true;
          const linked = dataset.templateId ? this.getTemplate(dataset.templateId) : null;
          return (
            !!template && !!linked && templateFingerprint(template) === templateFingerprint(linked)
          );
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] || null
    );
  }

  // --- Run Methods ---

  /** Insert/update a run status while retaining previous successful extraction records. */
  saveRun(run: DatasetRun): void {
    this.requireDatabase();
    this.runsRepo.upsert(
      {
        id: run.id,
        dataset_id: run.datasetId,
        template_id: run.templateId || null,
        status: run.status,
        row_count: run.rowCount,
        duration_ms: run.durationMs || null,
        summary: run.summary || null,
        error: run.error || null,
        created_at: run.createdAt,
        completed_at: run.completedAt || null,
        template_version: run.templateVersion ?? null,
        quality_report_json: run.qualityReport ? JSON.stringify(run.qualityReport) : null,
      },
      'id'
    );
  }

  /** Read newest-first run history with insertion order as a stable timestamp tie-breaker. */
  getRuns(datasetId: string): DatasetRun[] {
    this.requireDatabase();
    const rows = this.runsRepo.find({
      where: { dataset_id: datasetId },
      orderBy: 'created_at DESC, rowid DESC',
    });
    return rows.map((row: any) => ({
      id: row.id,
      datasetId: row.dataset_id,
      templateId: row.template_id,
      templateVersion: row.template_version ?? undefined,
      ...(row.quality_report_json ? { qualityReport: JSON.parse(row.quality_report_json) } : {}),
      status: row.status,
      rowCount: row.row_count,
      durationMs: row.duration_ms,
      summary: row.summary,
      error: row.error,
      createdAt: row.created_at,
      completedAt: row.completed_at,
    }));
  }

  /** Build a paginated run view and reject run IDs belonging to another dataset. */
  getDatasetView(id: string, runId?: string, offset = 0, limit = 100, search?: string) {
    const dataset = this.getDataset(id);
    if (!dataset) throw new Error(`Dataset not found: ${id}`);
    const runs = this.getRuns(id);
    const selected = runId ? runs.find((run) => run.id === runId) : runs[0];
    if (runId && !selected) throw new Error('Run does not belong to this dataset.');
    const items = selected
      ? this.getItems(id, selected.id, limit, offset, search)
      : this.getItems(id, undefined, limit, offset, search);
    const rows = items.map((item) => item.data);
    let total = selected?.rowCount ?? rows.length;
    if (search && search.trim()) {
      let countQuery = 'SELECT COUNT(*) as count FROM datahub_items WHERE dataset_id = ?';
      const countParams: any[] = [id];
      if (selected) {
        countQuery += ' AND run_id = ?';
        countParams.push(selected.id);
      }
      countQuery += ' AND data_json LIKE ?';
      countParams.push(`%${search.trim()}%`);
      const res = this.db.prepare(countQuery).get(...countParams) as { count: number } | undefined;
      total = res?.count ?? rows.length;
    }
    return {
      dataset: { ...dataset, schema: { ...dataset.schema, ...inferDatasetSchema(rows) } },
      runs,
      runId: selected?.id,
      rows,
      offset,
      limit,
      total,
    };
  }

  // --- Item Methods ---

  /** Insert one batch of extracted records atomically; empty batches do not write. */
  saveItems(items: DatasetItem[]): void {
    this.requireDatabase();
    if (items.length === 0) return;
    const records: ItemRow[] = items.map((item) => ({
      id: item.id,
      dataset_id: item.datasetId,
      run_id: item.runId,
      data_json: JSON.stringify(item.data),
      created_at: item.createdAt,
    }));
    this.itemsRepo.insertMany(records);
  }

  /** Read an entire run for exports/diffs; interactive views continue to use paginated getItems. */
  getAllItems(datasetId: string, runId?: string): DatasetItem[] {
    return this.getItems(datasetId, runId, 2_147_483_647);
  }

  /** Read a page from a specific run or the latest successful run, preserving legacy record reads. */
  getItems(datasetId: string, runId?: string, limit = 500, offset = 0, search?: string): DatasetItem[] {
    this.requireDatabase();
    if (!runId) {
      const runs = this.getRuns(datasetId);
      runId = runs.find((run) => run.status === 'completed')?.id;
      if (runs.length && !runId) return [];
    }
    let query = 'SELECT * FROM datahub_items WHERE dataset_id = ?';
    const params: any[] = [datasetId];

    if (runId) {
      query += ' AND run_id = ?';
      params.push(runId);
    }
    if (search && search.trim()) {
      query += ' AND data_json LIKE ?';
      params.push(`%${search.trim()}%`);
    }
    query += ' ORDER BY created_at ASC, rowid ASC LIMIT ? OFFSET ?';
    params.push(limit, offset);

    const rows = this.db.prepare(query).all(...params);
    return rows.map((row: any) => ({
      id: row.id,
      datasetId: row.dataset_id,
      runId: row.run_id,
      data: JSON.parse(row.data_json),
      createdAt: row.created_at,
    }));
  }
}

let defaultStore: DatasetStore | null = null;
/** Lazily open the process-wide DataHub store only when a consumer needs persistence. */
export function getDatasetStore(): DatasetStore {
  if (!defaultStore) {
    defaultStore = new DatasetStore();
  }
  return defaultStore;
}

/** List persisted datasets newest-first; enrich summaries separately for catalog consumers. */
export function listDatasets(): Dataset[] {
  const store = getDatasetStore();
  return store.listDatasets().map((dataset) => ({
    ...dataset,
    schema: Object.keys(dataset.schema).length
      ? dataset.schema
      : inferDatasetSchema(
          store.getItems(dataset.id, undefined, 100).map((item) => item.data),
          dataset.templateId ? store.getTemplate(dataset.templateId)?.templates : []
        ),
    latestRun: store.getRuns(dataset.id)[0],
  }));
}

/** Expose the canonical saved-workflow catalog to host integrations. */
export function listExtractionTemplates(): ExtractionTemplate[] {
  const store = getDatasetStore();
  return store.listTemplates().map((template) => ({
    ...template,
    pendingReviewCount: store.templateHistory.pendingCount(template.id),
  }));
}

/** Build a paginated run view and reject run IDs belonging to another dataset. */
export function getDatasetView(id: string, runId?: string, offset = 0, limit = 100, search?: string) {
  return getDatasetStore().getDatasetView(id, runId, offset, limit, search);
}
