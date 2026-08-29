import type { BaseMessage } from '@langchain/core/messages';
import type { RunnableConfig } from '@langchain/core/runnables';
import type { Checkpoint, CheckpointMetadata, CheckpointTuple } from '@langchain/langgraph';
import type { ImportedSessionMeta, SessionMeta, SessionSearchHit } from '../../types/session.js';
import type { BranchStore } from '../session/conversationBranches.js';
import type { ScheduledTask, ScheduleRun } from '../../types/schedule.js';
import type { CoworkProject } from '../../types/cowork.js';
import type {
  Dataset,
  DatasetItem,
  DatasetRun,
  ExtractionTemplate,
} from '../../types/datahub.js';

export type StorageProviderKind = 'sqlite' | 'postgres' | 'memory';

export interface StorageTenantContext {
  tenantId?: string;
  workspaceId?: string;
  userId?: string;
}

export interface CheckpointSnapshotInfo {
  id: string;
  createdAt: string;
  label: string;
}

/**
 * Session storage repository interface.
 */
export interface SessionStorageProvider {
  save(name: string, messages: BaseMessage[], context?: StorageTenantContext): Promise<void> | void;
  load(name: string, context?: StorageTenantContext): Promise<BaseMessage[] | null> | BaseMessage[] | null;
  list(context?: StorageTenantContext): Promise<SessionMeta[]> | SessionMeta[];
  delete(name: string, context?: StorageTenantContext): Promise<boolean> | boolean;
  getLastSession(context?: StorageTenantContext): Promise<string | null> | string | null;
  /** Sets or clears the display title (identity `name` is unchanged). Optional: not every backend supports it. */
  setTitle?(name: string, title: string | null, context?: StorageTenantContext): Promise<boolean> | boolean;
  /** Pins or unpins an existing chat. Optional: not every backend supports it. */
  setPinned?(name: string, pinned: boolean, context?: StorageTenantContext): Promise<boolean> | boolean;
  /** Archives or restores an existing chat. Optional: not every backend supports it. */
  setArchived?(name: string, archived: boolean, context?: StorageTenantContext): Promise<boolean> | boolean;
  /** The chat's edited-message versions (empty when never edited). Optional: not every backend supports it. */
  getBranches?(name: string, context?: StorageTenantContext): Promise<BranchStore> | BranchStore;
  /** Saves the transcript and its branch store together. Optional: not every backend supports it. */
  saveBranched?(name: string, messages: BaseMessage[], branches: BranchStore, context?: StorageTenantContext): Promise<void> | void;
  /**
   * Stores a chat imported from another app with its original title and dates; returns false
   * (and changes nothing) when the name is already taken. Optional: not every backend supports it.
   */
  importSession?(name: string, messages: BaseMessage[], meta: ImportedSessionMeta, context?: StorageTenantContext): Promise<boolean> | boolean;
  /** True when a chat with this name is stored. Optional, used with importSession. */
  hasSession?(name: string, context?: StorageTenantContext): Promise<boolean> | boolean;
  /** Finds chats whose message content contains the query (one hit per chat, newest first). */
  searchContent?(query: string, limit?: number, context?: StorageTenantContext): Promise<SessionSearchHit[]> | SessionSearchHit[];
}

/**
 * Schedule and recurring task storage repository interface.
 */
export interface ScheduleStorageProvider {
  listSchedules(projectRoot?: string, context?: StorageTenantContext): Promise<ScheduledTask[]> | ScheduledTask[];
  getSchedule(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<ScheduledTask | null> | ScheduledTask | null;
  saveSchedule(task: ScheduledTask, projectRoot?: string, context?: StorageTenantContext): Promise<void> | void;
  deleteSchedule(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<boolean> | boolean;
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
  ): Promise<ScheduledTask | null> | ScheduledTask | null;
  listRuns(scheduleId: string, projectRoot?: string, context?: StorageTenantContext): Promise<ScheduleRun[]> | ScheduleRun[];
  appendRun(run: ScheduleRun, projectRoot?: string, context?: StorageTenantContext): Promise<ScheduleRun> | ScheduleRun;
  updateRun(
    scheduleId: string,
    runId: string,
    patch: Partial<ScheduleRun>,
    projectRoot?: string,
    context?: StorageTenantContext,
  ): Promise<ScheduleRun | null> | ScheduleRun | null;
}

/**
 * Cowork project metadata storage repository interface.
 */
export interface CoworkProjectStorageProvider {
  listProjects(projectRoot?: string, context?: StorageTenantContext): Promise<CoworkProject[]> | CoworkProject[];
  getProject(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<CoworkProject | null> | CoworkProject | null;
  saveProject(project: CoworkProject, projectRoot?: string, context?: StorageTenantContext): Promise<void> | void;
  deleteProject(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<boolean> | boolean;
  getLastProjectId?(projectRoot?: string, context?: StorageTenantContext): Promise<string | null> | string | null;
  setLastProjectId?(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<void> | void;
}

/**
 * DataHub extraction templates and dataset storage repository interface.
 */
export interface DataHubStorageProvider {
  listTemplates(context?: StorageTenantContext): Promise<ExtractionTemplate[]> | ExtractionTemplate[];
  getTemplate(id: string, context?: StorageTenantContext): Promise<ExtractionTemplate | null> | ExtractionTemplate | null;
  saveTemplate(template: ExtractionTemplate, context?: StorageTenantContext): Promise<void> | void;
  deleteTemplate(id: string, context?: StorageTenantContext): Promise<boolean> | boolean;

  listDatasets(context?: StorageTenantContext): Promise<Dataset[]> | Dataset[];
  getDataset(id: string, context?: StorageTenantContext): Promise<Dataset | null> | Dataset | null;
  findDatasetByTemplate?(templateId: string, context?: StorageTenantContext): Promise<Dataset | null> | Dataset | null;
  saveDataset(dataset: Dataset, context?: StorageTenantContext): Promise<void> | void;
  deleteDataset(id: string, context?: StorageTenantContext): Promise<boolean> | boolean;

  listRuns(datasetId: string, context?: StorageTenantContext): Promise<DatasetRun[]> | DatasetRun[];
  getRun(id: string, context?: StorageTenantContext): Promise<DatasetRun | null> | DatasetRun | null;
  saveRun(run: DatasetRun, context?: StorageTenantContext): Promise<void> | void;

  getItems(datasetId: string, runId?: string, context?: StorageTenantContext): Promise<DatasetItem[]> | DatasetItem[];
  insertItems(items: DatasetItem[], context?: StorageTenantContext): Promise<void> | void;

  getDatasetView?(
    id: string,
    runId?: string,
    offset?: number,
    limit?: number,
    search?: string,
    context?: StorageTenantContext,
  ): Promise<any> | any;
  databasePath?: string;
  schedules?: any;
  templateHistory?: any;
  transaction?<T>(operation: () => T): T;
  getRawStore?(): any;
}

/**
 * Checkpoint storage repository interface for agent execution history rollback.
 */
export interface CheckpointStorageProvider {
  listSnapshots(threadId: string, limit?: number, context?: StorageTenantContext): Promise<CheckpointSnapshotInfo[]>;
  getTupleAt(threadId: string, checkpointId: string, context?: StorageTenantContext): Promise<CheckpointTuple | undefined>;
  put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    context?: StorageTenantContext,
  ): Promise<RunnableConfig>;
}

/**
 * Unified storage provider interface.
 * Implemented by backends (SQLite for desktop local, Postgres for hosted multi-tenant web).
 */
export interface StorageProvider {
  readonly id: string;
  readonly kind: StorageProviderKind;
  sessions: SessionStorageProvider;
  schedules: ScheduleStorageProvider;
  projects: CoworkProjectStorageProvider;
  datahub: DataHubStorageProvider;
  checkpoints: CheckpointStorageProvider;
  initialize(): Promise<void>;
  close(): Promise<void>;
}

export interface StorageProviderConfig {
  kind?: StorageProviderKind;
  projectRoot?: string;
  connectionString?: string;
  tenantId?: string;
  workspaceId?: string;
  options?: Record<string, unknown>;
}
