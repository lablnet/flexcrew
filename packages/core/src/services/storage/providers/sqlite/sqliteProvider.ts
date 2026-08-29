import type { BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { Checkpoint, CheckpointMetadata, CheckpointTuple } from '@langchain/langgraph';
import type {
  StorageProvider,
  SessionStorageProvider,
  ScheduleStorageProvider,
  CoworkProjectStorageProvider,
  DataHubStorageProvider,
  CheckpointStorageProvider,
  CheckpointSnapshotInfo,
  StorageTenantContext,
} from '../../types.js';
import type { ImportedSessionMeta, SessionMeta, SessionSearchHit } from '../../../../types/session.js';
import type { ScheduledTask, ScheduleRun } from '../../../../types/schedule.js';
import type { CoworkProject } from '../../../../types/cowork.js';
import type {
  Dataset,
  DatasetItem,
  DatasetRun,
  ExtractionTemplate,
} from '../../../../types/datahub.js';
import type { BranchStore } from '../../../session/conversationBranches.js';
import { SessionStore } from '../../../session/sessionStore.js';
import {
  listSchedules,
  saveSchedule,
  deleteSchedule,
  updateScheduleRun,
} from '../../../schedule/scheduleStore.js';
import {
  listScheduleRuns,
  appendScheduleRun,
  updateScheduleRunRecord,
} from '../../../schedule/scheduleRunStore.js';
import {
  listCoworkProjects,
  saveCoworkProject,
  deleteCoworkProject,
  getLastCoworkProjectId,
  setLastCoworkProjectId,
} from '../../../cowork/coworkProjectStore.js';
import { closeAll } from '../../../../utils/closeAll.js';
import { closeDatasetStore, DatasetStore, getDatasetStore } from '../../../datahub/datasetStore.js';
import { FileCheckpointSaver } from '../../../session/fileCheckpointer.js';
import { TableRepository } from '../../../../db/orm.js';
import { closeAllProjectDatabases, getProjectDatabase } from '../../../session/projectDatabase.js';

export class SqliteSessionAdapter implements SessionStorageProvider {
  private stores = new Map<string, SessionStore>();
  private defaultProjectRoot: string;

  constructor(defaultProjectRoot: string) {
    this.defaultProjectRoot = defaultProjectRoot;
  }

  private getStore(projectRoot?: string): SessionStore {
    const root = projectRoot || this.defaultProjectRoot;
    let store = this.stores.get(root);
    if (!store) {
      store = new SessionStore(root);
      this.stores.set(root, store);
    }
    return store;
  }

  save(name: string, messages: BaseMessage[], context?: StorageTenantContext): void {
    const store = this.getStore(context?.workspaceId);
    store.save(name, messages);
  }

  load(name: string, context?: StorageTenantContext): BaseMessage[] | null {
    const store = this.getStore(context?.workspaceId);
    return store.load(name);
  }

  list(context?: StorageTenantContext): SessionMeta[] {
    const store = this.getStore(context?.workspaceId);
    return store.list();
  }

  delete(name: string, context?: StorageTenantContext): boolean {
    const store = this.getStore(context?.workspaceId);
    return store.delete(name);
  }

  getLastSession(context?: StorageTenantContext): string | null {
    const store = this.getStore(context?.workspaceId);
    return store.getLastSession();
  }

  /** Release every cached store's SQLite handle; stores reopen lazily on next use. */
  close(): void {
    const stores = [...this.stores.values()];
    this.stores.clear();
    closeAll(stores);
  }

  setTitle(name: string, title: string | null, context?: StorageTenantContext): boolean {
    return this.getStore(context?.workspaceId).setTitle(name, title);
  }

  setPinned(name: string, pinned: boolean, context?: StorageTenantContext): boolean {
    return this.getStore(context?.workspaceId).setPinned(name, pinned);
  }

  setArchived(name: string, archived: boolean, context?: StorageTenantContext): boolean {
    return this.getStore(context?.workspaceId).setArchived(name, archived);
  }

  getBranches(name: string, context?: StorageTenantContext): BranchStore {
    return this.getStore(context?.workspaceId).getBranches(name);
  }

  saveBranched(name: string, messages: BaseMessage[], branches: BranchStore, context?: StorageTenantContext): void {
    this.getStore(context?.workspaceId).saveBranched(name, messages, branches);
  }

  searchContent(query: string, limit?: number, context?: StorageTenantContext): SessionSearchHit[] {
    return this.getStore(context?.workspaceId).search(query, limit);
  }

  importSession(name: string, messages: BaseMessage[], meta: ImportedSessionMeta, context?: StorageTenantContext): boolean {
    return this.getStore(context?.workspaceId).importSession(name, messages, meta);
  }

  hasSession(name: string, context?: StorageTenantContext): boolean {
    return this.getStore(context?.workspaceId).has(name);
  }
}

export class SqliteScheduleAdapter implements ScheduleStorageProvider {
  private defaultProjectRoot: string;

  constructor(defaultProjectRoot: string) {
    this.defaultProjectRoot = defaultProjectRoot;
  }

  private resolveRoot(projectRoot?: string, context?: StorageTenantContext): string {
    return projectRoot || context?.workspaceId || this.defaultProjectRoot;
  }

  listSchedules(projectRoot?: string, context?: StorageTenantContext): ScheduledTask[] {
    return listSchedules(this.resolveRoot(projectRoot, context));
  }

  getSchedule(id: string, projectRoot?: string, context?: StorageTenantContext): ScheduledTask | null {
    return this.listSchedules(projectRoot, context).find((s) => s.id === id) ?? null;
  }

  saveSchedule(task: ScheduledTask, projectRoot?: string, context?: StorageTenantContext): void {
    saveSchedule(this.resolveRoot(projectRoot, context), task);
  }

  deleteSchedule(id: string, projectRoot?: string, context?: StorageTenantContext): boolean {
    return deleteSchedule(this.resolveRoot(projectRoot, context), id);
  }

  updateScheduleRunMeta(
    id: string,
    meta: {
      lastRunAt: string;
      lastRunStatus: ScheduledTask['lastRunStatus'];
      lastRunSummary?: string;
      lastRunDurationMs?: number;
    },
    projectRoot?: string,
    context?: StorageTenantContext,
  ): ScheduledTask | null {
    return updateScheduleRun(this.resolveRoot(projectRoot, context), id, meta);
  }

  listRuns(scheduleId: string, projectRoot?: string, context?: StorageTenantContext): ScheduleRun[] {
    return listScheduleRuns(this.resolveRoot(projectRoot, context), scheduleId);
  }

  appendRun(run: ScheduleRun, projectRoot?: string, context?: StorageTenantContext): ScheduleRun {
    return appendScheduleRun(this.resolveRoot(projectRoot, context), run);
  }

  updateRun(
    scheduleId: string,
    runId: string,
    patch: Partial<ScheduleRun>,
    projectRoot?: string,
    context?: StorageTenantContext,
  ): ScheduleRun | null {
    return updateScheduleRunRecord(this.resolveRoot(projectRoot, context), scheduleId, runId, patch);
  }
}

export class SqliteCoworkProjectAdapter implements CoworkProjectStorageProvider {
  private defaultProjectRoot: string;

  constructor(defaultProjectRoot: string) {
    this.defaultProjectRoot = defaultProjectRoot;
  }

  private resolveRoot(projectRoot?: string, context?: StorageTenantContext): string {
    return projectRoot || context?.workspaceId || this.defaultProjectRoot;
  }

  private getRepo(projectRoot: string): TableRepository<any> | null {
    const db = getProjectDatabase(projectRoot);
    if (!db) return null;
    return new TableRepository<any>(db as any, 'cowork_projects');
  }

  listProjects(projectRoot?: string, context?: StorageTenantContext): CoworkProject[] {
    const root = this.resolveRoot(projectRoot, context);
    const repo = this.getRepo(root);
    if (repo) {
      try {
        const rows = repo.find({ orderBy: 'created_at DESC' });
        if (rows.length > 0) {
          return rows.map((r: any) => JSON.parse(r.data_json) as CoworkProject);
        }
      } catch {
        // fallback to file store
      }
    }
    return listCoworkProjects(root);
  }

  getProject(id: string, projectRoot?: string, context?: StorageTenantContext): CoworkProject | null {
    const root = this.resolveRoot(projectRoot, context);
    const repo = this.getRepo(root);
    if (repo) {
      try {
        const row = repo.findById(id);
        if (row?.data_json) return JSON.parse(row.data_json) as CoworkProject;
      } catch {
        // fallback
      }
    }
    const all = listCoworkProjects(root);
    return all.find((p) => p.id === id) ?? null;
  }

  saveProject(project: CoworkProject, projectRoot?: string, context?: StorageTenantContext): void {
    const root = this.resolveRoot(projectRoot, context);
    saveCoworkProject(root, project);
    const repo = this.getRepo(root);
    if (repo) {
      try {
        const now = new Date().toISOString();
        repo.upsert(
          {
            id: project.id,
            name: project.name,
            workspace_path: project.workDir ?? null,
            instructions: project.instructions ?? null,
            created_at: project.createdAt || now,
            updated_at: project.updatedAt || now,
            data_json: JSON.stringify(project),
          },
          'id'
        );
      } catch {
        // ignore
      }
    }
  }

  deleteProject(id: string, projectRoot?: string, context?: StorageTenantContext): boolean {
    const root = this.resolveRoot(projectRoot, context);
    const res = deleteCoworkProject(root, id);
    const repo = this.getRepo(root);
    if (repo) {
      try {
        repo.deleteById(id);
      } catch {
        // ignore
      }
    }
    return res;
  }

  getLastProjectId(projectRoot?: string, context?: StorageTenantContext): string | null {
    const root = this.resolveRoot(projectRoot, context);
    const db = getProjectDatabase(root);
    if (db) {
      try {
        const metaRepo = new TableRepository<any>(db as any, 'store_meta');
        const row = metaRepo.findById('last_cowork_project_id', 'key');
        if (row?.value) return row.value;
      } catch {
        // fallback
      }
    }
    return getLastCoworkProjectId(root);
  }

  setLastProjectId(id: string, projectRoot?: string, context?: StorageTenantContext): void {
    const root = this.resolveRoot(projectRoot, context);
    setLastCoworkProjectId(root, id);
    const db = getProjectDatabase(root);
    if (db) {
      try {
        const metaRepo = new TableRepository<any>(db as any, 'store_meta');
        metaRepo.upsert({ key: 'last_cowork_project_id', value: id }, 'key');
      } catch {
        // fallback
      }
    }
  }
}

export class SqliteDataHubAdapter implements DataHubStorageProvider {
  private customStore?: DatasetStore;

  constructor(private readonly customPath?: string) {
    if (customPath) {
      this.customStore = new DatasetStore(customPath);
    }
  }

  private getStore(): DatasetStore {
    // A custom store closed by close() is reopened on next use, like the shared default store.
    if (this.customPath && !this.customStore) this.customStore = new DatasetStore(this.customPath);
    return this.customStore ?? getDatasetStore();
  }

  /** Release this adapter's DataHub database handle; it reopens lazily on next use. */
  close(): void {
    if (this.customPath) {
      // Only ever close the store this adapter owns; closing twice is a no-op.
      const store = this.customStore;
      this.customStore = undefined;
      store?.close();
    } else {
      closeDatasetStore();
    }
  }

  getRawStore(): DatasetStore {
    return this.getStore();
  }

  get databasePath(): string {
    return this.getStore().databasePath;
  }

  get schedules() {
    return this.getStore().schedules;
  }

  get templateHistory() {
    return this.getStore().templateHistory;
  }

  transaction<T>(operation: () => T): T {
    return this.getStore().transaction(operation);
  }

  findDatasetByTemplate(templateId: string): Dataset | null {
    return this.getStore().findDatasetByTemplate(templateId);
  }

  getDatasetView(id: string, runId?: string, offset = 0, limit = 50, search?: string) {
    return this.getStore().getDatasetView(id, runId, offset, limit, search);
  }

  listTemplates(): ExtractionTemplate[] {
    return this.getStore().listTemplates();
  }

  getTemplate(id: string): ExtractionTemplate | null {
    return this.getStore().getTemplate(id);
  }

  saveTemplate(template: ExtractionTemplate): void {
    this.getStore().saveTemplate(template);
  }

  deleteTemplate(id: string): boolean {
    this.getStore().deleteTemplate(id);
    return true;
  }

  listDatasets(): Dataset[] {
    return this.getStore().listDatasets();
  }

  getDataset(id: string): Dataset | null {
    return this.getStore().getDataset(id);
  }

  saveDataset(dataset: Dataset): void {
    this.getStore().saveDataset(dataset);
  }

  deleteDataset(id: string): boolean {
    this.getStore().deleteDataset(id);
    return true;
  }

  listRuns(datasetId: string): DatasetRun[] {
    return this.getStore().getRuns(datasetId);
  }

  getRun(id: string): DatasetRun | null {
    const all = this.getStore().listDatasets();
    for (const d of all) {
      const runs = this.getStore().getRuns(d.id);
      const match = runs.find((r) => r.id === id);
      if (match) return match;
    }
    return null;
  }

  saveRun(run: DatasetRun): void {
    this.getStore().saveRun(run);
  }

  getItems(datasetId: string, runId?: string): DatasetItem[] {
    return this.getStore().getAllItems(datasetId, runId);
  }

  insertItems(items: DatasetItem[]): void {
    this.getStore().saveItems(items);
  }
}

export class SqliteCheckpointAdapter implements CheckpointStorageProvider {
  private checkpointers = new Map<string, FileCheckpointSaver>();
  private defaultProjectRoot: string;

  constructor(defaultProjectRoot: string) {
    this.defaultProjectRoot = defaultProjectRoot;
  }

  private getCheckpointer(projectRoot?: string): FileCheckpointSaver {
    const root = projectRoot || this.defaultProjectRoot;
    let saver = this.checkpointers.get(root);
    if (!saver) {
      saver = new FileCheckpointSaver(root, true);
      this.checkpointers.set(root, saver);
    }
    return saver;
  }

  async listSnapshots(threadId: string, limit?: number, context?: StorageTenantContext): Promise<CheckpointSnapshotInfo[]> {
    const saver = this.getCheckpointer(context?.workspaceId);
    return saver.listSnapshots(threadId, limit);
  }

  async getTupleAt(threadId: string, checkpointId: string, context?: StorageTenantContext): Promise<CheckpointTuple | undefined> {
    const saver = this.getCheckpointer(context?.workspaceId);
    return saver.getTupleAt(threadId, checkpointId);
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    context?: StorageTenantContext,
  ): Promise<RunnableConfig> {
    const saver = this.getCheckpointer(context?.workspaceId);
    return saver.put(config, checkpoint, metadata);
  }
}

/**
 * SQLite Storage Provider for local Desktop and CLI.
 */
export class SqliteStorageProvider implements StorageProvider {
  readonly id = 'sqlite-local';
  readonly kind = 'sqlite' as const;

  sessions: SessionStorageProvider;
  schedules: ScheduleStorageProvider;
  projects: CoworkProjectStorageProvider;
  datahub: DataHubStorageProvider;
  checkpoints: CheckpointStorageProvider;

  private readonly sessionAdapter: SqliteSessionAdapter;
  private readonly datahubAdapter: SqliteDataHubAdapter;

  constructor(projectRoot: string = process.cwd(), datahubDbPath?: string) {
    this.sessionAdapter = new SqliteSessionAdapter(projectRoot);
    this.sessions = this.sessionAdapter;
    this.schedules = new SqliteScheduleAdapter(projectRoot);
    this.projects = new SqliteCoworkProjectAdapter(projectRoot);
    this.datahubAdapter = new SqliteDataHubAdapter(datahubDbPath);
    this.datahub = this.datahubAdapter;
    this.checkpoints = new SqliteCheckpointAdapter(projectRoot);
  }

  async initialize(): Promise<void> {
    // SQLite databases are self-initializing through their respective table schemas.
  }

  /**
   * Release open SQLite handles: session stores, the shared project connections and the
   * DataHub database. Later calls reopen them lazily, so closing is safe even while the
   * provider stays active; Windows needs it before deleting folders that hold open files.
   */
  async close(): Promise<void> {
    // Each step runs even if an earlier one throws, so one stuck handle cannot leak the rest.
    try {
      this.sessionAdapter.close();
    } finally {
      try {
        this.datahubAdapter.close();
      } finally {
        closeAllProjectDatabases();
      }
    }
  }
}
