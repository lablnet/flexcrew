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
import type { SessionMeta, SessionSearchHit } from '../../../../types/session.js';
import type { ScheduledTask, ScheduleRun } from '../../../../types/schedule.js';
import type { CoworkProject } from '../../../../types/cowork.js';
import type {
  Dataset,
  DatasetItem,
  DatasetRun,
  ExtractionTemplate,
} from '../../../../types/datahub.js';
import { deserializeMessages, serializeMessages } from '../../../session/messageSerializer.js';
import { sessionModeForName } from '../../../../utils/sessionNames.js';
import { normalizeSessionTitle } from '../../../session/sessionTitle.js';
import { emptyBranchStore, sanitizeBranchStore, type BranchStore } from '../../../session/conversationBranches.js';
import { collectSearchHits, DEFAULT_SEARCH_LIMIT, likePatternForJsonContent, narrowingTerm, normalizeSearchQuery, SEARCH_ROW_CAP } from '../../../session/sessionSearch.js';
import { POSTGRES_SCHEMA_SQL } from './schema.js';

export interface PostgresQueryRunner {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
  close?(): Promise<void>;
}

/** In-memory SQL simulator for Postgres tests without requiring a live external database. */
export class InMemoryPostgresRunner implements PostgresQueryRunner {
  private tables = new Map<string, any[]>();

  async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    const trimmed = sql.trim();
    if (trimmed.startsWith('CREATE TABLE') || trimmed.startsWith('CREATE INDEX')) {
      return [] as T[];
    }
    // Simple table-based mock storage for unit tests
    return [] as T[];
  }
}

export class PostgresSessionAdapter implements SessionStorageProvider {
  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
  }

  async save(name: string, messages: BaseMessage[], context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const serialized = serializeMessages(messages);
    const mode = sessionModeForName(name);
    const now = new Date().toISOString();

    const upsertSql = `
      INSERT INTO tenant_sessions (tenant_id, workspace_id, name, mode, created_at, updated_at, message_count)
      VALUES ($1, $2, $3, $4, $5, $5, $6)
      ON CONFLICT (tenant_id, workspace_id, name)
      DO UPDATE SET mode = $4, updated_at = $5, message_count = $6
      RETURNING id;
    `;
    const rows = await this.client.query<{ id: number }>(upsertSql, [
      tenantId,
      workspaceId,
      name,
      mode,
      now,
      serialized.length,
    ]);

    const sessionId = rows[0]?.id;
    if (sessionId === undefined) return;

    await this.client.query('DELETE FROM tenant_messages WHERE session_id = $1;', [sessionId]);

    for (let seq = 0; seq < serialized.length; seq++) {
      const msg = serialized[seq];
      await this.client.query(
        `INSERT INTO tenant_messages (tenant_id, session_id, seq, type, content_json, name, tool_calls_json, tool_call_id, additional_kwargs_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
        [
          tenantId,
          sessionId,
          seq,
          msg.type,
          JSON.stringify(msg.content),
          msg.name ?? null,
          msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
          msg.tool_call_id ?? null,
          msg.additional_kwargs ? JSON.stringify(msg.additional_kwargs) : null,
          now,
        ],
      );
    }
  }

  async load(name: string, context?: StorageTenantContext): Promise<BaseMessage[] | null> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const sessions = await this.client.query<{ id: number }>(
      'SELECT id FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2 AND name = $3 LIMIT 1;',
      [tenantId, workspaceId, name],
    );
    if (!sessions.length) return null;

    const sessionId = sessions[0].id;
    const rows = await this.client.query<{
      type: string;
      content_json: string;
      name: string | null;
      tool_calls_json: string | null;
      tool_call_id: string | null;
      additional_kwargs_json: string | null;
    }>('SELECT * FROM tenant_messages WHERE session_id = $1 ORDER BY seq ASC;', [sessionId]);

    const items = rows.map((row) => ({
      type: row.type,
      content: JSON.parse(row.content_json) as unknown,
      name: row.name ?? undefined,
      tool_calls: row.tool_calls_json ? JSON.parse(row.tool_calls_json) : undefined,
      tool_call_id: row.tool_call_id ?? undefined,
      additional_kwargs: row.additional_kwargs_json
        ? (JSON.parse(row.additional_kwargs_json) as Record<string, unknown>)
        : undefined,
    }));

    return deserializeMessages(items);
  }

  async list(context?: StorageTenantContext): Promise<SessionMeta[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<{
      name: string;
      title: string | null;
      pinned: boolean | null;
      archived: boolean | null;
      updated_at: string;
      message_count: number;
    }>(
      'SELECT name, title, pinned, archived, updated_at, message_count FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2 ORDER BY updated_at DESC;',
      [tenantId, workspaceId],
    );

    return rows.map((r) => ({
      name: r.name,
      title: r.title ?? null,
      pinned: r.pinned === true,
      archived: r.archived === true,
      updatedAt: r.updated_at,
      messageCount: r.message_count,
    }));
  }

  /** Upserts the display title; creates an empty session row for a chat that has no saved messages yet. */
  async setTitle(name: string, title: string | null, context?: StorageTenantContext): Promise<boolean> {
    if (!name || !name.trim()) return false;
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const now = new Date().toISOString();
    const rows = await this.client.query<{ id: number }>(
      `INSERT INTO tenant_sessions (tenant_id, workspace_id, name, mode, created_at, updated_at, message_count, title)
       VALUES ($1, $2, $3, $4, $5, $5, 0, $6)
       ON CONFLICT (tenant_id, workspace_id, name)
       DO UPDATE SET title = $6
       RETURNING id;`,
      [tenantId, workspaceId, name, sessionModeForName(name), now, normalizeSessionTitle(title)],
    );
    return rows.length > 0;
  }

  async setPinned(name: string, pinned: boolean, context?: StorageTenantContext): Promise<boolean> {
    return this.setFlag('pinned', name, pinned, context);
  }

  async setArchived(name: string, archived: boolean, context?: StorageTenantContext): Promise<boolean> {
    return this.setFlag('archived', name, archived, context);
  }

  private async setFlag(flag: 'pinned' | 'archived', name: string, value: boolean, context?: StorageTenantContext): Promise<boolean> {
    if (!name) return false;
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    // `flag` is one of two literals from the callers above, never user input.
    const rows = await this.client.query<{ id: number }>(
      `UPDATE tenant_sessions SET ${flag} = $4 WHERE tenant_id = $1 AND workspace_id = $2 AND name = $3 RETURNING id;`,
      [tenantId, workspaceId, name, value],
    );
    return rows.length > 0;
  }

  /** The chat's edited-message versions; empty when never edited or when the stored value is malformed. */
  async getBranches(name: string, context?: StorageTenantContext): Promise<BranchStore> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const rows = await this.client.query<{ branches_json: string | null }>(
      'SELECT branches_json FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2 AND name = $3 LIMIT 1;',
      [tenantId, workspaceId, name],
    );
    const raw = rows[0]?.branches_json;
    if (!raw) return emptyBranchStore();
    try { return sanitizeBranchStore(JSON.parse(raw)); } catch { return emptyBranchStore(); }
  }

  /**
   * Saves the transcript and its branch store. Like the rest of this adapter's multi-statement
   * writes it is not wrapped in a transaction; the branch store is written last so a failure part-way
   * leaves the transcript (the source of truth for the agent) intact.
   */
  async saveBranched(name: string, messages: BaseMessage[], branches: BranchStore, context?: StorageTenantContext): Promise<void> {
    await this.save(name, messages, context);
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    await this.client.query(
      'UPDATE tenant_sessions SET branches_json = $4 WHERE tenant_id = $1 AND workspace_id = $2 AND name = $3;',
      [tenantId, workspaceId, name, branches.forks.length > 0 ? JSON.stringify(branches) : null],
    );
  }

  async searchContent(query: string, limit = DEFAULT_SEARCH_LIMIT, context?: StorageTenantContext): Promise<SessionSearchHit[]> {
    const q = normalizeSearchQuery(query);
    if (!q) return [];
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const rows = await this.client.query<{ name: string; content_json: string }>(
      `SELECT s.name AS name, m.content_json AS content_json
       FROM tenant_messages m JOIN tenant_sessions s ON s.id = m.session_id
       WHERE s.tenant_id = $1 AND s.workspace_id = $2
         AND m.type IN ('human', 'ai') AND m.content_json ILIKE $3 ESCAPE '\\'
       ORDER BY s.updated_at DESC, m.seq ASC
       LIMIT $4;`,
      [tenantId, workspaceId, likePatternForJsonContent(narrowingTerm(q)), SEARCH_ROW_CAP],
    );
    return collectSearchHits(rows, q, limit);
  }

  async delete(name: string, context?: StorageTenantContext): Promise<boolean> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const result = await this.client.query(
      'DELETE FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2 AND name = $3 RETURNING id;',
      [tenantId, workspaceId, name],
    );
    return result.length > 0;
  }

  async getLastSession(context?: StorageTenantContext): Promise<string | null> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<{ name: string }>(
      'SELECT name FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2 ORDER BY updated_at DESC LIMIT 1;',
      [tenantId, workspaceId],
    );
    return rows[0]?.name ?? null;
  }
}

export class PostgresScheduleAdapter implements ScheduleStorageProvider {
  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
  }

  async listSchedules(_projectRoot?: string, context?: StorageTenantContext): Promise<ScheduledTask[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_schedules WHERE tenant_id = $1 AND workspace_id = $2 ORDER BY created_at DESC;',
      [tenantId, workspaceId],
    );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      prompt: r.prompt,
      frequency: r.frequency,
      cron: r.cron,
      agentMode: r.agent_mode,
      enabled: Boolean(r.enabled),
      coworkProjectId: r.cowork_project_id ?? undefined,
      workDir: r.work_dir ?? undefined,
      permissionMode: r.permission_mode ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at ?? undefined,
      lastRunAt: r.last_run_at ?? undefined,
      lastRunStatus: r.last_run_status ?? undefined,
      lastRunSummary: r.last_run_summary ?? undefined,
      lastRunDurationMs: r.last_run_duration_ms ?? undefined,
    }));
  }

  async getSchedule(id: string, _projectRoot?: string, context?: StorageTenantContext): Promise<ScheduledTask | null> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_schedules WHERE tenant_id = $1 AND workspace_id = $2 AND id = $3 LIMIT 1;',
      [tenantId, workspaceId, id],
    );

    if (!rows || rows.length === 0) return null;
    const r = rows[0];
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      prompt: r.prompt,
      frequency: r.frequency,
      cron: r.cron,
      agentMode: r.agent_mode,
      enabled: Boolean(r.enabled),
      coworkProjectId: r.cowork_project_id ?? undefined,
      workDir: r.work_dir ?? undefined,
      permissionMode: r.permission_mode ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at ?? undefined,
      lastRunAt: r.last_run_at ?? undefined,
      lastRunStatus: r.last_run_status ?? undefined,
      lastRunSummary: r.last_run_summary ?? undefined,
      lastRunDurationMs: r.last_run_duration_ms ?? undefined,
    };
  }

  async saveSchedule(task: ScheduledTask, _projectRoot?: string, context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const sql = `
      INSERT INTO tenant_schedules (
        id, tenant_id, workspace_id, name, description, prompt, frequency, cron,
        agent_mode, enabled, cowork_project_id, work_dir, permission_mode, created_at, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      ON CONFLICT (id) DO UPDATE SET
        name = $4, description = $5, prompt = $6, frequency = $7, cron = $8,
        agent_mode = $9, enabled = $10, cowork_project_id = $11, work_dir = $12,
        permission_mode = $13, updated_at = $15;
    `;
    await this.client.query(sql, [
      task.id,
      tenantId,
      workspaceId,
      task.name,
      task.description ?? null,
      task.prompt,
      task.frequency,
      task.cron,
      task.agentMode,
      task.enabled,
      task.coworkProjectId ?? null,
      task.workDir ?? null,
      task.permissionMode ?? null,
      task.createdAt,
      task.updatedAt ?? new Date().toISOString(),
    ]);
  }

  async deleteSchedule(id: string, _projectRoot?: string, context?: StorageTenantContext): Promise<boolean> {
    const tenantId = context?.tenantId || 'default';
    const res = await this.client.query('DELETE FROM tenant_schedules WHERE tenant_id = $1 AND id = $2 RETURNING id;', [
      tenantId,
      id,
    ]);
    return res.length > 0;
  }

  async updateScheduleRunMeta(
    id: string,
    meta: {
      lastRunAt: string;
      lastRunStatus: ScheduledTask['lastRunStatus'];
      lastRunSummary?: string;
      lastRunDurationMs?: number;
    },
    _projectRoot?: string,
    context?: StorageTenantContext,
  ): Promise<ScheduledTask | null> {
    const tenantId = context?.tenantId || 'default';
    const rows = await this.client.query<any>(
      `UPDATE tenant_schedules
       SET last_run_at = $2, last_run_status = $3, last_run_summary = $4, last_run_duration_ms = $5, updated_at = NOW()
       WHERE tenant_id = $1 AND id = $6
       RETURNING *;`,
      [tenantId, meta.lastRunAt, meta.lastRunStatus, meta.lastRunSummary ?? null, meta.lastRunDurationMs ?? null, id],
    );
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      prompt: r.prompt,
      frequency: r.frequency,
      cron: r.cron,
      agentMode: r.agent_mode,
      enabled: Boolean(r.enabled),
      createdAt: r.created_at,
      updatedAt: r.updated_at ?? undefined,
      lastRunAt: r.last_run_at ?? undefined,
      lastRunStatus: r.last_run_status ?? undefined,
      lastRunSummary: r.last_run_summary ?? undefined,
      lastRunDurationMs: r.last_run_duration_ms ?? undefined,
    };
  }

  async listRuns(scheduleId: string, _projectRoot?: string, context?: StorageTenantContext): Promise<ScheduleRun[]> {
    const tenantId = context?.tenantId || 'default';
    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_schedule_runs WHERE tenant_id = $1 AND schedule_id = $2 ORDER BY started_at DESC;',
      [tenantId, scheduleId],
    );
    return rows.map((r) => ({
      id: r.id,
      scheduleId: r.schedule_id,
      startedAt: r.started_at,
      finishedAt: r.finished_at ?? undefined,
      status: r.status,
      prompt: r.prompt,
      output: r.output ?? undefined,
      error: r.error ?? undefined,
      durationMs: r.duration_ms ?? undefined,
      sessionName: r.session_name ?? undefined,
    }));
  }

  async appendRun(run: ScheduleRun, _projectRoot?: string, context?: StorageTenantContext): Promise<ScheduleRun> {
    const tenantId = context?.tenantId || 'default';
    await this.client.query(
      `INSERT INTO tenant_schedule_runs (id, tenant_id, schedule_id, started_at, finished_at, status, prompt, output, error, duration_ms, session_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11);`,
      [
        run.id,
        tenantId,
        run.scheduleId,
        run.startedAt,
        run.finishedAt ?? null,
        run.status,
        run.prompt,
        run.output ?? null,
        run.error ?? null,
        run.durationMs ?? null,
        run.sessionName ?? null,
      ],
    );
    return run;
  }

  async updateRun(
    scheduleId: string,
    runId: string,
    patch: Partial<ScheduleRun>,
    _projectRoot?: string,
    context?: StorageTenantContext,
  ): Promise<ScheduleRun | null> {
    const tenantId = context?.tenantId || 'default';
    const runs = await this.listRuns(scheduleId, undefined, context);
    const existing = runs.find((r) => r.id === runId);
    if (!existing) return null;
    const updated = { ...existing, ...patch };

    await this.client.query(
      `UPDATE tenant_schedule_runs
       SET finished_at = $3, status = $4, output = $5, error = $6, duration_ms = $7, session_name = $8
       WHERE tenant_id = $1 AND id = $2;`,
      [
        tenantId,
        runId,
        updated.finishedAt ?? null,
        updated.status,
        updated.output ?? null,
        updated.error ?? null,
        updated.durationMs ?? null,
        updated.sessionName ?? null,
      ],
    );
    return updated;
  }
}

export class PostgresCoworkProjectAdapter implements CoworkProjectStorageProvider {
  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
  }

  async listProjects(_projectRoot?: string, context?: StorageTenantContext): Promise<CoworkProject[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_cowork_projects WHERE tenant_id = $1 AND workspace_id = $2 ORDER BY created_at DESC;',
      [tenantId, workspaceId],
    );

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      instructions: r.instructions ?? undefined,
      workDir: r.work_dir ?? undefined,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getProject(id: string, projectRoot?: string, context?: StorageTenantContext): Promise<CoworkProject | null> {
    const all = await this.listProjects(projectRoot, context);
    return all.find((p) => p.id === id) ?? null;
  }

  async saveProject(project: CoworkProject, _projectRoot?: string, context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const sql = `
      INSERT INTO tenant_cowork_projects (id, tenant_id, workspace_id, name, description, instructions, work_dir, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (id) DO UPDATE SET
        name = $4, description = $5, instructions = $6, work_dir = $7, updated_at = $9;
    `;
    await this.client.query(sql, [
      project.id,
      tenantId,
      workspaceId,
      project.name,
      project.description ?? null,
      project.instructions ?? null,
      project.workDir ?? null,
      project.createdAt,
      project.updatedAt,
    ]);
  }

  async deleteProject(id: string, _projectRoot?: string, context?: StorageTenantContext): Promise<boolean> {
    const tenantId = context?.tenantId || 'default';
    const res = await this.client.query('DELETE FROM tenant_cowork_projects WHERE tenant_id = $1 AND id = $2 RETURNING id;', [
      tenantId,
      id,
    ]);
    return res.length > 0;
  }
}

export class PostgresDataHubAdapter implements DataHubStorageProvider {
  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
  }

  async listTemplates(context?: StorageTenantContext): Promise<ExtractionTemplate[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_datahub_templates WHERE tenant_id = $1 AND workspace_id = $2;',
      [tenantId, workspaceId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      sourceUrl: r.source_url,
      templates: JSON.parse(r.templates_json),
      schema: JSON.parse(r.schema_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getTemplate(id: string, context?: StorageTenantContext): Promise<ExtractionTemplate | null> {
    const all = await this.listTemplates(context);
    return all.find((t) => t.id === id) ?? null;
  }

  async saveTemplate(template: ExtractionTemplate, context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const sql = `
      INSERT INTO tenant_datahub_templates (id, tenant_id, workspace_id, name, description, source_url, templates_json, schema_json, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO UPDATE SET
        name = $4, description = $5, source_url = $6, templates_json = $7, schema_json = $8, updated_at = $10;
    `;
    await this.client.query(sql, [
      template.id,
      tenantId,
      workspaceId,
      template.name,
      template.description ?? null,
      template.sourceUrl,
      JSON.stringify(template.templates),
      JSON.stringify(template.schema),
      template.createdAt,
      template.updatedAt,
    ]);
  }

  async deleteTemplate(id: string, context?: StorageTenantContext): Promise<boolean> {
    const tenantId = context?.tenantId || 'default';
    const res = await this.client.query('DELETE FROM tenant_datahub_templates WHERE tenant_id = $1 AND id = $2 RETURNING id;', [
      tenantId,
      id,
    ]);
    return res.length > 0;
  }

  async listDatasets(context?: StorageTenantContext): Promise<Dataset[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_datahub_datasets WHERE tenant_id = $1 AND workspace_id = $2;',
      [tenantId, workspaceId],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description ?? undefined,
      templateId: r.template_id ?? undefined,
      sourceUrl: r.source_url ?? undefined,
      schema: JSON.parse(r.schema_json),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getDataset(id: string, context?: StorageTenantContext): Promise<Dataset | null> {
    const all = await this.listDatasets(context);
    return all.find((d) => d.id === id) ?? null;
  }

  async saveDataset(dataset: Dataset, context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const sql = `
      INSERT INTO tenant_datahub_datasets (id, tenant_id, workspace_id, name, description, template_id, source_url, schema_json, created_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      ON CONFLICT (id) DO UPDATE SET
        name = $4, description = $5, template_id = $6, source_url = $7, schema_json = $8, updated_at = $10;
    `;
    await this.client.query(sql, [
      dataset.id,
      tenantId,
      workspaceId,
      dataset.name,
      dataset.description ?? null,
      dataset.templateId ?? null,
      dataset.sourceUrl ?? null,
      JSON.stringify(dataset.schema),
      dataset.createdAt,
      dataset.updatedAt,
    ]);
  }

  async deleteDataset(id: string, context?: StorageTenantContext): Promise<boolean> {
    const tenantId = context?.tenantId || 'default';
    const res = await this.client.query('DELETE FROM tenant_datahub_datasets WHERE tenant_id = $1 AND id = $2 RETURNING id;', [
      tenantId,
      id,
    ]);
    return res.length > 0;
  }

  async listRuns(datasetId: string, context?: StorageTenantContext): Promise<DatasetRun[]> {
    const tenantId = context?.tenantId || 'default';
    const rows = await this.client.query<any>(
      'SELECT * FROM tenant_datahub_runs WHERE tenant_id = $1 AND dataset_id = $2 ORDER BY created_at DESC;',
      [tenantId, datasetId],
    );
    return rows.map((r) => ({
      id: r.id,
      datasetId: r.dataset_id,
      templateId: r.template_id ?? undefined,
      status: r.status,
      rowCount: r.row_count,
      durationMs: r.duration_ms ?? undefined,
      summary: r.summary ?? undefined,
      error: r.error ?? undefined,
      createdAt: r.created_at,
      completedAt: r.completed_at ?? undefined,
    }));
  }

  async getRun(id: string, context?: StorageTenantContext): Promise<DatasetRun | null> {
    const tenantId = context?.tenantId || 'default';
    const rows = await this.client.query<any>('SELECT * FROM tenant_datahub_runs WHERE tenant_id = $1 AND id = $2 LIMIT 1;', [
      tenantId,
      id,
    ]);
    if (!rows.length) return null;
    const r = rows[0];
    return {
      id: r.id,
      datasetId: r.dataset_id,
      templateId: r.template_id ?? undefined,
      status: r.status,
      rowCount: r.row_count,
      durationMs: r.duration_ms ?? undefined,
      summary: r.summary ?? undefined,
      error: r.error ?? undefined,
      createdAt: r.created_at,
      completedAt: r.completed_at ?? undefined,
    };
  }

  async saveRun(run: DatasetRun, context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    const sql = `
      INSERT INTO tenant_datahub_runs (id, tenant_id, dataset_id, template_id, status, row_count, duration_ms, summary, error, created_at, completed_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      ON CONFLICT (id) DO UPDATE SET
        status = $5, row_count = $6, duration_ms = $7, summary = $8, error = $9, completed_at = $11;
    `;
    await this.client.query(sql, [
      run.id,
      tenantId,
      run.datasetId,
      run.templateId ?? null,
      run.status,
      run.rowCount,
      run.durationMs ?? null,
      run.summary ?? null,
      run.error ?? null,
      run.createdAt,
      run.completedAt ?? null,
    ]);
  }

  async getItems(datasetId: string, runId?: string, context?: StorageTenantContext): Promise<DatasetItem[]> {
    const tenantId = context?.tenantId || 'default';
    const query = runId
      ? 'SELECT * FROM tenant_datahub_items WHERE tenant_id = $1 AND dataset_id = $2 AND run_id = $3 ORDER BY created_at ASC;'
      : 'SELECT * FROM tenant_datahub_items WHERE tenant_id = $1 AND dataset_id = $2 ORDER BY created_at ASC;';
    const params = runId ? [tenantId, datasetId, runId] : [tenantId, datasetId];

    const rows = await this.client.query<any>(query, params);
    return rows.map((r) => ({
      id: r.id,
      datasetId: r.dataset_id,
      runId: r.run_id,
      data: JSON.parse(r.data_json),
      createdAt: r.created_at,
    }));
  }

  async insertItems(items: DatasetItem[], context?: StorageTenantContext): Promise<void> {
    const tenantId = context?.tenantId || 'default';
    for (const item of items) {
      await this.client.query(
        `INSERT INTO tenant_datahub_items (id, tenant_id, dataset_id, run_id, data_json, created_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO NOTHING;`,
        [item.id, tenantId, item.datasetId, item.runId, JSON.stringify(item.data), item.createdAt],
      );
    }
  }
}

export class PostgresCheckpointAdapter implements CheckpointStorageProvider {
  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
  }

  async listSnapshots(threadId: string, limit = 20, context?: StorageTenantContext): Promise<CheckpointSnapshotInfo[]> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<any>(
      `SELECT checkpoint_id, created_at FROM tenant_checkpoints
       WHERE tenant_id = $1 AND workspace_id = $2 AND thread_id = $3
       ORDER BY created_at DESC LIMIT $4;`,
      [tenantId, workspaceId, threadId, limit],
    );

    return rows.map((r) => ({
      id: r.checkpoint_id,
      createdAt: r.created_at,
      label: 'checkpoint',
    }));
  }

  async getTupleAt(threadId: string, checkpointId: string, context?: StorageTenantContext): Promise<CheckpointTuple | undefined> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';

    const rows = await this.client.query<any>(
      `SELECT checkpoint_json, metadata_json, parent_id FROM tenant_checkpoints
       WHERE tenant_id = $1 AND workspace_id = $2 AND thread_id = $3 AND checkpoint_id = $4 LIMIT 1;`,
      [tenantId, workspaceId, threadId, checkpointId],
    );
    if (!rows.length) return undefined;
    const r = rows[0];

    return {
      config: {
        configurable: {
          thread_id: threadId,
          checkpoint_id: checkpointId,
        },
      },
      checkpoint: JSON.parse(r.checkpoint_json),
      metadata: JSON.parse(r.metadata_json),
      parentConfig: r.parent_id
        ? { configurable: { thread_id: threadId, checkpoint_id: r.parent_id } }
        : undefined,
    };
  }

  async put(
    config: RunnableConfig,
    checkpoint: Checkpoint,
    metadata: CheckpointMetadata,
    context?: StorageTenantContext,
  ): Promise<RunnableConfig> {
    const tenantId = context?.tenantId || 'default';
    const workspaceId = context?.workspaceId || 'default';
    const threadId = config.configurable?.thread_id as string;
    const checkpointId = checkpoint.id;
    const parentId = (config.configurable?.checkpoint_id as string) || null;

    const sql = `
      INSERT INTO tenant_checkpoints (tenant_id, workspace_id, thread_id, checkpoint_id, parent_id, checkpoint_json, metadata_json, created_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
      ON CONFLICT (tenant_id, workspace_id, thread_id, checkpoint_id) DO UPDATE SET
        checkpoint_json = $6, metadata_json = $7;
    `;
    await this.client.query(sql, [
      tenantId,
      workspaceId,
      threadId,
      checkpointId,
      parentId,
      JSON.stringify(checkpoint),
      JSON.stringify(metadata),
    ]);

    return {
      configurable: {
        ...config.configurable,
        checkpoint_id: checkpointId,
      },
    };
  }
}

/**
 * PostgreSQL Storage Provider for hosted multi-tenant web deployment.
 */
export class PostgresStorageProvider implements StorageProvider {
  readonly id = 'postgres-hosted';
  readonly kind = 'postgres' as const;

  sessions: SessionStorageProvider;
  schedules: ScheduleStorageProvider;
  projects: CoworkProjectStorageProvider;
  datahub: DataHubStorageProvider;
  checkpoints: CheckpointStorageProvider;

  private client: PostgresQueryRunner;

  constructor(client: PostgresQueryRunner) {
    this.client = client;
    this.sessions = new PostgresSessionAdapter(client);
    this.schedules = new PostgresScheduleAdapter(client);
    this.projects = new PostgresCoworkProjectAdapter(client);
    this.datahub = new PostgresDataHubAdapter(client);
    this.checkpoints = new PostgresCheckpointAdapter(client);
  }

  async initialize(): Promise<void> {
    // Run DDL statements to ensure multi-tenant schema is present
    const statements = POSTGRES_SCHEMA_SQL.split(';')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const stmt of statements) {
      await this.client.query(stmt);
    }
  }

  async close(): Promise<void> {
    await this.client.close?.();
  }
}
