import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { HumanMessage, AIMessage, type BaseMessage } from '@langchain/core/messages';
import {
  createStorageProvider,
  getStorageProvider,
  setStorageProvider,
  resetStorageProvider,
  resolveStorageKind,
} from '../../../src/services/storage/factory.js';
import { SqliteStorageProvider } from '../../../src/services/storage/providers/sqlite/sqliteProvider.js';
import {
  PostgresStorageProvider,
  InMemoryPostgresRunner,
  type PostgresQueryRunner,
} from '../../../src/services/storage/providers/postgres/postgresProvider.js';
import { createAgent } from '../../../src/agent/factory.js';
import { ChatAgent } from '../../../src/agent/ChatAgent.js';
import { saveHistory, loadHistory, listSessions, loadSession } from '../../../src/agent/lifecycle/history.js';
import { listCheckpoints } from '../../../src/agent/lifecycle/checkpoints.js';
import type {
  StorageProvider,
  SessionStorageProvider,
  CheckpointStorageProvider,
  StorageTenantContext,
} from '../../../src/services/storage/types.js';

describe('Storage Providers', () => {
  let tmpDir: string;
  const originalEnv = { ...process.env };

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-storage-test-'));
    process.env.FLEXCREW_HOME = tmpDir;
    delete process.env.STORAGE_PROVIDER;
    delete process.env.FLEXCREW_DEPLOYMENT;
    delete process.env.DEPLOYMENT;
    resetStorageProvider();
  });

  afterEach(() => {
    resetStorageProvider();
    process.env = { ...originalEnv };
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  });

  describe('SqliteStorageProvider.close', () => {
    it('releases SQLite files so the store folder can be deleted, and reopens on next use', async () => {
      const projectRoot = path.join(tmpDir, 'project');
      fs.mkdirSync(projectRoot, { recursive: true });
      const provider = new SqliteStorageProvider(projectRoot);
      provider.sessions.save('closing', [new HumanMessage('before close')]);
      await provider.close();
      // Windows refuses to delete a file that still has an open handle.
      const storeDir = path.join(tmpDir, 'projects');
      fs.rmSync(storeDir, { recursive: true, force: true });
      expect(fs.existsSync(storeDir)).toBe(false);
      provider.sessions.save('reopened', [new AIMessage('after close')]);
      expect(provider.sessions.load('reopened')?.[0].content).toBe('after close');
      await provider.close();
    });

    it('also releases the DataHub database and reopens it on next use', async () => {
      const dbPath = path.join(tmpDir, 'datahub', 'custom.sqlite');
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      const provider = new SqliteStorageProvider(path.join(tmpDir, 'project'), dbPath);
      const before = provider.datahub.databasePath;
      await provider.close();
      // Closing again must not touch the shared default DataHub store this adapter never owned.
      await provider.close();
      // Windows refuses to delete a database file that still has an open handle.
      fs.rmSync(path.dirname(dbPath), { recursive: true, force: true });
      expect(fs.existsSync(dbPath)).toBe(false);
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
      expect(provider.datahub.databasePath).toBe(before);
      await provider.close();
    });
  });

  describe('resolveStorageKind', () => {
    it('defaults to sqlite when no config or env is set', () => {
      expect(resolveStorageKind()).toBe('sqlite');
    });

    it('prefers explicit kind passed in arguments', () => {
      expect(resolveStorageKind('postgres')).toBe('postgres');
      expect(resolveStorageKind('sqlite')).toBe('sqlite');
    });

    it('respects STORAGE_PROVIDER environment variable', () => {
      process.env.STORAGE_PROVIDER = 'postgres';
      expect(resolveStorageKind()).toBe('postgres');
    });

    it('respects FLEXCREW_DEPLOYMENT environment variable', () => {
      process.env.FLEXCREW_DEPLOYMENT = 'web';
      expect(resolveStorageKind()).toBe('postgres');
    });
  });

  describe('createStorageProvider factory', () => {
    it('creates SqliteStorageProvider by default', () => {
      const provider = createStorageProvider({ projectRoot: tmpDir });
      expect(provider.kind).toBe('sqlite');
      expect(provider).toBeInstanceOf(SqliteStorageProvider);
      expect(provider.sessions).toBeDefined();
      expect(provider.schedules).toBeDefined();
      expect(provider.projects).toBeDefined();
      expect(provider.datahub).toBeDefined();
      expect(provider.checkpoints).toBeDefined();
    });

    it('creates PostgresStorageProvider when kind is postgres', () => {
      const provider = createStorageProvider({ kind: 'postgres' });
      expect(provider.kind).toBe('postgres');
      expect(provider).toBeInstanceOf(PostgresStorageProvider);
    });

    it('manages singleton instance via getStorageProvider / setStorageProvider', () => {
      const initial = getStorageProvider(tmpDir);
      expect(initial.kind).toBe('sqlite');
      expect(getStorageProvider(tmpDir)).toBe(initial);

      const custom = new PostgresStorageProvider(new InMemoryPostgresRunner());
      setStorageProvider(custom);
      expect(getStorageProvider()).toBe(custom);
    });
  });

  describe('SqliteStorageProvider', () => {
    it('saves, loads, lists, and deletes sessions', () => {
      const provider = new SqliteStorageProvider(tmpDir);
      const messages = [new HumanMessage('Hello SQLite'), new AIMessage('Hello user')];

      provider.sessions.save('test-session', messages);
      const loaded = provider.sessions.load('test-session');
      expect(loaded).toHaveLength(2);
      expect(loaded?.[0].content).toBe('Hello SQLite');

      const list = provider.sessions.list();
      expect(list.some((s) => s.name === 'test-session')).toBe(true);

      const last = provider.sessions.getLastSession();
      expect(last).toBe('test-session');

      const deleted = provider.sessions.delete('test-session');
      expect(deleted).toBe(true);
      expect(provider.sessions.load('test-session')).toBeNull();
    });

    it('manages scheduled tasks, run metadata, and execution history', () => {
      const provider = new SqliteStorageProvider(tmpDir);
      const task = {
        id: 'sched-1',
        name: 'Daily report',
        prompt: 'Generate status report',
        frequency: 'daily' as const,
        cron: '0 9 * * *',
        agentMode: 'cowork' as const,
        enabled: true,
        createdAt: new Date().toISOString(),
      };

      provider.schedules.saveSchedule(task);
      const all = provider.schedules.listSchedules();
      expect(all.some((t) => t.id === 'sched-1')).toBe(true);

      const retrieved = provider.schedules.getSchedule('sched-1');
      expect(retrieved?.name).toBe('Daily report');

      // Append run history
      const run = {
        id: 'run-1',
        scheduleId: 'sched-1',
        prompt: 'Generate status report',
        status: 'success' as const,
        summary: 'Report completed',
        durationMs: 1250,
        startedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
      };
      provider.schedules.appendRun(run);
      const runs = provider.schedules.listRuns('sched-1');
      expect(runs.length).toBeGreaterThanOrEqual(1);
      expect(runs.some((r) => r.id === 'run-1')).toBe(true);

      // Update run metadata
      provider.schedules.updateScheduleRunMeta('sched-1', {
        lastRunAt: new Date().toISOString(),
        lastRunStatus: 'success',
        lastRunSummary: 'Updated run summary',
      });
      const updated = provider.schedules.getSchedule('sched-1');
      expect(updated?.lastRunSummary).toBe('Updated run summary');

      const deleted = provider.schedules.deleteSchedule('sched-1');
      expect(deleted).toBe(true);
    });

    it('manages cowork projects', () => {
      const provider = new SqliteStorageProvider(tmpDir);
      const project = {
        id: 'proj-1',
        name: 'Marketing Campaign',
        description: 'Q4 deliverables',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      provider.projects.saveProject(project);
      const all = provider.projects.listProjects();
      expect(all.some((p) => p.id === 'proj-1')).toBe(true);

      const retrieved = provider.projects.getProject('proj-1');
      expect(retrieved?.name).toBe('Marketing Campaign');

      const deleted = provider.projects.deleteProject('proj-1');
      expect(deleted).toBe(true);
      expect(provider.projects.getProject('proj-1')).toBeNull();
    });

    it('manages DataHub extraction templates and datasets', () => {
      const provider = new SqliteStorageProvider(tmpDir);

      // Template CRUD
      const template = {
        id: 'tmpl-1',
        name: 'Product Scraper',
        sourceUrl: 'https://example.com/products',
        templates: [{ name: 'item', selector: '.card', fields: [] }],
        schema: { title: 'string', price: 'number' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      provider.datahub.saveTemplate(template);
      const templates = provider.datahub.listTemplates();
      expect(templates.some((t) => t.id === 'tmpl-1')).toBe(true);
      expect(provider.datahub.getTemplate('tmpl-1')?.name).toBe('Product Scraper');

      // Dataset CRUD
      const dataset = {
        id: 'ds-1',
        templateId: 'tmpl-1',
        name: 'Sample Dataset',
        schema: { title: 'string' },
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      provider.datahub.saveDataset(dataset);
      const datasets = provider.datahub.listDatasets();
      expect(datasets.some((d) => d.id === 'ds-1')).toBe(true);
      expect(provider.datahub.getDataset('ds-1')?.name).toBe('Sample Dataset');

      // Runs & Items
      const run = {
        id: 'run-100',
        datasetId: 'ds-1',
        templateId: 'tmpl-1',
        status: 'completed' as const,
        rowCount: 1,
        createdAt: new Date().toISOString(),
      };
      provider.datahub.saveRun(run);
      const runs = provider.datahub.listRuns('ds-1');
      expect(runs.some((r) => r.id === 'run-100')).toBe(true);

      const item = {
        id: 'item-1',
        datasetId: 'ds-1',
        runId: 'run-100',
        data: { title: 'Laptop Pro', price: 999 },
        createdAt: new Date().toISOString(),
      };
      provider.datahub.insertItems([item]);
      const items = provider.datahub.getItems('ds-1', 'run-100');
      expect(items.length).toBe(1);
      expect(items[0].data.title).toBe('Laptop Pro');

      // Cleanup
      expect(provider.datahub.deleteTemplate('tmpl-1')).toBe(true);
      expect(provider.datahub.deleteDataset('ds-1')).toBe(true);
    });

    it('interacts with checkpoint saver', async () => {
      const provider = new SqliteStorageProvider(tmpDir);
      const snapshots = await provider.checkpoints.listSnapshots('test-thread');
      expect(Array.isArray(snapshots)).toBe(true);
    });

    it('initializes and closes cleanly', async () => {
      const provider = new SqliteStorageProvider(tmpDir);
      await expect(provider.initialize()).resolves.not.toThrow();
      await expect(provider.close()).resolves.not.toThrow();
    });
  });

  describe('PostgresStorageProvider with Multi-Tenant Isolation', () => {
    it('executes schema initialization statements without errors', async () => {
      const queries: string[] = [];
      const mockRunner: PostgresQueryRunner = {
        async query<T = any>(sql: string): Promise<T[]> {
          queries.push(sql);
          return [] as T[];
        },
      };

      const provider = new PostgresStorageProvider(mockRunner);
      await provider.initialize();
      expect(queries.length).toBeGreaterThan(5);
      expect(queries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS tenant_sessions'))).toBe(true);
      expect(queries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS tenant_schedules'))).toBe(true);
      expect(queries.some((q) => q.includes('CREATE TABLE IF NOT EXISTS tenant_checkpoints'))).toBe(true);
    });

    describe('session pin, archive and content search', () => {
      const makeRunner = (rows: any[] = []) => {
        const calls: Array<{ sql: string; params: unknown[] }> = [];
        const runner: PostgresQueryRunner = {
          async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
            calls.push({ sql: sql.trim(), params });
            return rows as T[];
          },
        };
        return { runner, calls };
      };

      it('adds pinned and archived columns idempotently', async () => {
        const { runner, calls } = makeRunner();
        await new PostgresStorageProvider(runner).initialize();
        expect(calls.some(c => /ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE/.test(c.sql))).toBe(true);
        expect(calls.some(c => /ADD COLUMN IF NOT EXISTS archived BOOLEAN NOT NULL DEFAULT FALSE/.test(c.sql))).toBe(true);
      });

      it('updates a flag scoped to tenant and workspace and reports whether a chat matched', async () => {
        const hit = makeRunner([{ id: 3 }]);
        const sessions = new PostgresStorageProvider(hit.runner).sessions;
        expect(await sessions.setPinned!('chat-a', true, { tenantId: 't1', workspaceId: 'w1' } as any)).toBe(true);
        const call = hit.calls.at(-1)!;
        expect(call.sql).toMatch(/UPDATE tenant_sessions SET pinned = \$4 WHERE tenant_id = \$1 AND workspace_id = \$2 AND name = \$3/);
        expect(call.params).toEqual(['t1', 'w1', 'chat-a', true]);

        const miss = makeRunner([]);
        expect(await new PostgresStorageProvider(miss.runner).sessions.setArchived!('nope', true)).toBe(false);
      });

      it('lists pinned and archived flags', async () => {
        const { runner } = makeRunner([{ name: 'a', title: null, pinned: true, archived: false, updated_at: 'u', message_count: 1 }, { name: 'b', title: null, pinned: null, archived: true, updated_at: 'u', message_count: 1 }]);
        const list = await new PostgresStorageProvider(runner).sessions.list();
        expect(list.map(s => [s.pinned, s.archived])).toEqual([[true, false], [false, true]]);
      });

      it('searches content with a tenant-scoped, escaped ILIKE and verifies matches', async () => {
        const rows = [{ name: 'chat-a', content_json: JSON.stringify('the Launch plan') }, { name: 'chat-b', content_json: JSON.stringify([{ type: 'launch-x', text: 'nothing' }]) }];
        const { runner, calls } = makeRunner(rows);
        const hits = await new PostgresStorageProvider(runner).sessions.searchContent!('launch', 10, { tenantId: 't1', workspaceId: 'w1' } as any);
        expect(hits.map(h => h.name)).toEqual(['chat-a']);
        const call = calls.at(-1)!;
        expect(call.sql).toMatch(/ILIKE \$3 ESCAPE/);
        expect(call.params.slice(0, 3)).toEqual(['t1', 'w1', '%launch%']);
      });

      it('narrows a multi-word search to its longest word in the ILIKE pattern', async () => {
        const { runner, calls } = makeRunner([]);
        await new PostgresStorageProvider(runner).sessions.searchContent!('the launch checklist', 10);
        expect(calls.at(-1)!.params[2]).toBe('%checklist%');
      });

      it('does not query for too-short searches', async () => {
        const { runner, calls } = makeRunner();
        expect(await new PostgresStorageProvider(runner).sessions.searchContent!('a')).toEqual([]);
        expect(calls).toHaveLength(0);
      });
    });

    describe('session branches', () => {
      const makeRunner = (rows: any[] = []) => {
        const calls: Array<{ sql: string; params: unknown[] }> = [];
        const runner: PostgresQueryRunner = {
          async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
            calls.push({ sql: sql.trim(), params });
            return rows as T[];
          },
        };
        return { runner, calls };
      };
      const store = { version: 1 as const, forks: [{ id: 'f', parentId: null, active: 0, versions: [{ userMessageId: 'u1', tail: null }, { userMessageId: 'u2', tail: [] }] }] };

      it('adds the branches column idempotently', async () => {
        const { runner, calls } = makeRunner();
        await new PostgresStorageProvider(runner).initialize();
        expect(calls.some(c => /ADD COLUMN IF NOT EXISTS branches_json TEXT/.test(c.sql))).toBe(true);
      });

      it('reads the stored store, scoped to tenant and workspace', async () => {
        const { runner, calls } = makeRunner([{ branches_json: JSON.stringify(store) }]);
        const result = await new PostgresStorageProvider(runner).sessions.getBranches!('chat-a', { tenantId: 't1', workspaceId: 'w1' } as any);
        expect(result).toEqual(store);
        expect(calls.at(-1)!.params).toEqual(['t1', 'w1', 'chat-a']);
      });

      it('returns an empty store for missing, null or malformed data', async () => {
        for (const rows of [[], [{ branches_json: null }], [{ branches_json: '{not json' }], [{ branches_json: JSON.stringify({ version: 9 }) }]]) {
          const { runner } = makeRunner(rows);
          expect(await new PostgresStorageProvider(runner).sessions.getBranches!('x')).toEqual({ version: 1, forks: [] });
        }
      });

      it('saves the transcript first, then the branch store (null when empty)', async () => {
        const { runner, calls } = makeRunner([{ id: 5 }]);
        const sessions = new PostgresStorageProvider(runner).sessions;
        await sessions.saveBranched!('chat-a', [new HumanMessage('hi')], store, { tenantId: 't1', workspaceId: 'w1' } as any);
        const update = calls.at(-1)!;
        expect(update.sql).toMatch(/UPDATE tenant_sessions SET branches_json = \$4/);
        expect(update.params.slice(0, 3)).toEqual(['t1', 'w1', 'chat-a']);
        expect(JSON.parse(update.params[3] as string)).toEqual(store);
        expect(calls.findIndex(c => c.sql.startsWith('INSERT INTO tenant_sessions'))).toBeLessThan(calls.length - 1);

        await sessions.saveBranched!('chat-a', [new HumanMessage('hi')], { version: 1, forks: [] });
        expect(calls.at(-1)!.params[3]).toBeNull();
      });
    });

    describe('session titles', () => {
      const makeRunner = (rows: any[] = []) => {
        const calls: Array<{ sql: string; params: unknown[] }> = [];
        const runner: PostgresQueryRunner = {
          async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
            calls.push({ sql: sql.trim(), params });
            return rows as T[];
          },
        };
        return { runner, calls };
      };

      it('adds the title column idempotently during schema setup', async () => {
        const { runner, calls } = makeRunner();
        await new PostgresStorageProvider(runner).initialize();
        expect(calls.some(c => /ALTER TABLE tenant_sessions ADD COLUMN IF NOT EXISTS title/.test(c.sql))).toBe(true);
      });

      it('upserts a normalised title scoped to tenant and workspace (works for unsaved chats)', async () => {
        const { runner, calls } = makeRunner([{ id: 7 }]);
        const ok = await new PostgresStorageProvider(runner).sessions.setTitle!('chat-new', '  Hello   world ', { tenantId: 't1', workspaceId: 'w1' } as any);
        expect(ok).toBe(true);
        const call = calls.find(c => c.sql.startsWith('INSERT INTO tenant_sessions'))!;
        expect(call.sql).toMatch(/ON CONFLICT \(tenant_id, workspace_id, name\)\s+DO UPDATE SET title/);
        expect(call.params.slice(0, 3)).toEqual(['t1', 'w1', 'chat-new']);
        expect(call.params[5]).toBe('Hello world');
      });

      it('passes null to clear a blank title and rejects an empty name', async () => {
        const { runner, calls } = makeRunner([{ id: 1 }]);
        const sessions = new PostgresStorageProvider(runner).sessions;
        await sessions.setTitle!('chat-a', '   ');
        expect(calls.at(-1)!.params[5]).toBeNull();
        expect(await sessions.setTitle!(' ', 'x')).toBe(false);
      });

      it('returns the title when listing sessions', async () => {
        const { runner } = makeRunner([{ name: 'chat-a', title: 'Named', updated_at: 'u', message_count: 2 }, { name: 'chat-b', title: null, updated_at: 'u', message_count: 0 }]);
        const list = await new PostgresStorageProvider(runner).sessions.list();
        expect(list.map(s => s.title)).toEqual(['Named', null]);
      });
    });

    it('enforces strict tenant isolation across sessions, schedules, projects, and datahub', async () => {
      // Map-backed mock runner tracking tenant_id and workspace_id
      const store = {
        sessions: new Map<string, any>(),
        messages: new Map<string, any[]>(),
        schedules: new Map<string, any>(),
        scheduleRuns: new Map<string, any>(),
        projects: new Map<string, any>(),
        templates: new Map<string, any>(),
        datasets: new Map<string, any>(),
        checkpoints: new Map<string, any>(),
      };
      let sessionSeq = 1;

      const mockRunner: PostgresQueryRunner = {
        async query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
          const s = sql.trim();

          // Session Upsert
          if (s.startsWith('INSERT INTO tenant_sessions')) {
            const [tenantId, workspaceId, name, mode, , createdAt, messageCount] = params as any[];
            const key = `${tenantId}::${workspaceId}::${name}`;
            const existing = store.sessions.get(key);
            const id = existing?.id ?? sessionSeq++;
            const record = { id, tenant_id: tenantId, workspace_id: workspaceId, name, mode, updated_at: createdAt, message_count: messageCount };
            store.sessions.set(key, record);
            return [{ id }] as T[];
          }

          // Session Load ID
          if (s.includes('SELECT id FROM tenant_sessions')) {
            const [tenantId, workspaceId, name] = params as [string, string, string];
            const record = store.sessions.get(`${tenantId}::${workspaceId}::${name}`);
            return (record ? [{ id: record.id }] : []) as T[];
          }

          // Messages Insert
          if (s.startsWith('INSERT INTO tenant_messages')) {
            const [, sessionId, seq, type, contentJson] = params as any[];
            const list = store.messages.get(String(sessionId)) ?? [];
            list.push({ session_id: sessionId, seq, type, content_json: contentJson });
            store.messages.set(String(sessionId), list);
            return [] as T[];
          }

          // Messages Query
          if (s.includes('FROM tenant_messages WHERE session_id = $1')) {
            const [sessionId] = params as [number];
            const list = store.messages.get(String(sessionId)) ?? [];
            return list as T[];
          }

          // Session List
          if (s.includes('FROM tenant_sessions WHERE tenant_id = $1 AND workspace_id = $2')) {
            const [tenantId, workspaceId] = params as [string, string];
            const matching = [...store.sessions.values()].filter(
              (r) => r.tenant_id === tenantId && r.workspace_id === workspaceId,
            );
            return matching as T[];
          }

          // Schedules Insert
          if (s.startsWith('INSERT INTO tenant_schedules')) {
            const [id, tenantId, workspaceId, name, , prompt, frequency, cron, agentMode, enabled] = params as any[];
            store.schedules.set(`${tenantId}::${workspaceId}::${id}`, {
              id,
              tenant_id: tenantId,
              workspace_id: workspaceId,
              name,
              prompt,
              frequency,
              cron,
              agent_mode: agentMode,
              enabled,
              created_at: new Date().toISOString(),
            });
            return [] as T[];
          }

          // Schedules Query
          if (s.includes('FROM tenant_schedules WHERE tenant_id = $1 AND workspace_id = $2')) {
            const [tenantId, workspaceId, id] = params as [string, string, string | undefined];
            const matching = [...store.schedules.values()].filter(
              (r) => r.tenant_id === tenantId && r.workspace_id === workspaceId && (!id || r.id === id),
            );
            return matching as T[];
          }

          // Projects Insert
          if (s.startsWith('INSERT INTO tenant_cowork_projects')) {
            const [id, tenantId, workspaceId, name, description, workDir] = params as any[];
            store.projects.set(`${tenantId}::${workspaceId}::${id}`, {
              id,
              tenant_id: tenantId,
              workspace_id: workspaceId,
              name,
              description,
              work_dir: workDir,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
            return [] as T[];
          }

          // Projects Query
          if (s.includes('FROM tenant_cowork_projects WHERE tenant_id = $1 AND workspace_id = $2')) {
            const [tenantId, workspaceId, id] = params as [string, string, string | undefined];
            const matching = [...store.projects.values()].filter(
              (r) => r.tenant_id === tenantId && r.workspace_id === workspaceId && (!id || r.id === id),
            );
            return matching as T[];
          }

          // DataHub Template Insert
          if (s.startsWith('INSERT INTO tenant_datahub_templates')) {
            const [id, tenantId, workspaceId, name, , sourceUrl, templatesJson, schemaJson, createdAt, updatedAt] = params as any[];
            store.templates.set(`${tenantId}::${workspaceId}::${id}`, {
              id,
              tenant_id: tenantId,
              workspace_id: workspaceId,
              name,
              source_url: sourceUrl,
              templates_json: templatesJson,
              schema_json: schemaJson,
              created_at: createdAt,
              updated_at: updatedAt,
            });
            return [] as T[];
          }

          // DataHub Template Query
          if (s.includes('FROM tenant_datahub_templates WHERE tenant_id = $1 AND workspace_id = $2')) {
            const [tenantId, workspaceId] = params as [string, string];
            const matching = [...store.templates.values()].filter(
              (r) => r.tenant_id === tenantId && r.workspace_id === workspaceId,
            );
            return matching as T[];
          }

          // Checkpoint Insert
          if (s.startsWith('INSERT INTO tenant_checkpoints')) {
            const [tenantId, workspaceId, threadId, checkpointId, , checkpointJson, metadataJson] = params as any[];
            store.checkpoints.set(`${tenantId}::${workspaceId}::${threadId}::${checkpointId}`, {
              checkpoint_id: checkpointId,
              thread_id: threadId,
              tenant_id: tenantId,
              workspace_id: workspaceId,
              checkpoint_json: checkpointJson,
              metadata_json: metadataJson,
              created_at: new Date().toISOString(),
            });
            return [] as T[];
          }

          // Checkpoints Query
          if (s.includes('FROM tenant_checkpoints')) {
            const [tenantId, workspaceId, threadId] = params as [string, string, string];
            const matching = [...store.checkpoints.values()].filter(
              (r) => r.tenant_id === tenantId && r.workspace_id === workspaceId && r.thread_id === threadId,
            );
            return matching as T[];
          }

          return [] as T[];
        },
      };

      const provider = new PostgresStorageProvider(mockRunner);
      const tenantA: StorageTenantContext = { tenantId: 'tenant-alpha', workspaceId: 'ws-1' };
      const tenantB: StorageTenantContext = { tenantId: 'tenant-beta', workspaceId: 'ws-2' };

      // 1. Session Isolation
      await provider.sessions.save('shared-name', [new HumanMessage('Alpha message')], tenantA);
      const alphaSessions = await provider.sessions.list(tenantA);
      const betaSessions = await provider.sessions.list(tenantB);
      expect(alphaSessions.some((s) => s.name === 'shared-name')).toBe(true);
      expect(betaSessions.some((s) => s.name === 'shared-name')).toBe(false);

      const alphaMessages = await provider.sessions.load('shared-name', tenantA);
      const betaMessages = await provider.sessions.load('shared-name', tenantB);
      expect(alphaMessages).toHaveLength(1);
      expect(betaMessages).toBeNull();

      // 2. Schedule Isolation
      await provider.schedules.saveSchedule(
        {
          id: 'schedule-alpha',
          name: 'Alpha Scheduled Task',
          prompt: 'run job',
          frequency: 'hourly',
          cron: '0 * * * *',
          agentMode: 'code',
          enabled: true,
          createdAt: new Date().toISOString(),
        },
        undefined,
        tenantA,
      );
      const alphaSchedules = await provider.schedules.listSchedules(undefined, tenantA);
      const betaSchedules = await provider.schedules.listSchedules(undefined, tenantB);
      expect(alphaSchedules.some((s) => s.id === 'schedule-alpha')).toBe(true);
      expect(betaSchedules.some((s) => s.id === 'schedule-alpha')).toBe(false);

      const alphaSched = await provider.schedules.getSchedule('schedule-alpha', undefined, tenantA);
      const betaSched = await provider.schedules.getSchedule('schedule-alpha', undefined, tenantB);
      expect(alphaSched?.name).toBe('Alpha Scheduled Task');
      expect(betaSched).toBeNull();

      // 3. Cowork Project Isolation
      await provider.projects.saveProject(
        {
          id: 'project-alpha',
          name: 'Alpha Project',
          description: 'Secret Alpha Docs',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        undefined,
        tenantA,
      );
      const alphaProjects = await provider.projects.listProjects(undefined, tenantA);
      const betaProjects = await provider.projects.listProjects(undefined, tenantB);
      expect(alphaProjects.some((p) => p.id === 'project-alpha')).toBe(true);
      expect(betaProjects.some((p) => p.id === 'project-alpha')).toBe(false);

      // 4. DataHub Isolation
      await provider.datahub.saveTemplate(
        {
          id: 'template-alpha',
          name: 'Alpha Scraper',
          sourceUrl: 'https://alpha.example.com',
          templates: [],
          schema: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        tenantA,
      );
      const alphaTemplates = await provider.datahub.listTemplates(tenantA);
      const betaTemplates = await provider.datahub.listTemplates(tenantB);
      expect(alphaTemplates.some((t) => t.id === 'template-alpha')).toBe(true);
      expect(betaTemplates.some((t) => t.id === 'template-alpha')).toBe(false);

      // 5. Checkpoint Isolation
      await provider.checkpoints.put(
        { configurable: { thread_id: 'thread-alpha', checkpoint_id: 'chk-1' } },
        { v: 1, id: 'chk-1', ts: new Date().toISOString(), channel_values: {}, channel_versions: {}, versions_seen: {} },
        { source: 'update', step: 1, writes: {}, parents: {} },
        tenantA,
      );
      const alphaSnapshots = await provider.checkpoints.listSnapshots('thread-alpha', 20, tenantA);
      const betaSnapshots = await provider.checkpoints.listSnapshots('thread-alpha', 20, tenantB);
      expect(alphaSnapshots.some((s) => s.id === 'chk-1')).toBe(true);
      expect(betaSnapshots).toHaveLength(0);
    });
  });

  describe('Agent Runtime Integration (Wired to BaseAgent)', () => {
    it('routes session, history, and checkpoint operations through configured storageProvider', async () => {
      const savedSessions = new Map<string, BaseMessage[]>();
      const mockSessions: SessionStorageProvider = {
        save: vi.fn((name, msgs) => {
          savedSessions.set(name, msgs);
        }),
        load: vi.fn((name) => savedSessions.get(name) ?? null),
        list: vi.fn(() =>
          [...savedSessions.entries()].map(([name, msgs]) => ({
            name,
            updatedAt: new Date().toISOString(),
            messageCount: msgs.length,
          })),
        ),
        delete: vi.fn((name) => savedSessions.delete(name)),
        getLastSession: vi.fn(() => [...savedSessions.keys()][0] ?? null),
      };

      const mockCheckpoints: CheckpointStorageProvider = {
        listSnapshots: vi.fn(async () => [
          { id: 'snap-alpha', createdAt: '2026-11-12T00:00:00Z', label: 'Snapshot Alpha' },
        ]),
        getTupleAt: vi.fn(async () => undefined),
        put: vi.fn(async (cfg) => cfg),
      };

      const customProvider: StorageProvider = {
        id: 'test-custom-provider',
        kind: 'sqlite',
        sessions: mockSessions,
        schedules: {} as any,
        projects: {} as any,
        datahub: {} as any,
        checkpoints: mockCheckpoints,
        initialize: vi.fn(async () => {}),
        close: vi.fn(async () => {}),
      };

      process.env.OPENAI_API_KEY = 'test-key';
      const agent = createAgent({
        projectRoot: tmpDir,
        model: 'openai:gpt-4o',
        persistHistory: true,
        sessionName: 'hooked-session',
        storageProvider: customProvider,
      });

      // 1. Verify storageProvider is attached to agent runtime
      expect(agent.storageProvider).toBe(customProvider);

      // 2. saveHistory routes to customProvider.sessions.save
      agent.context.addMessage(new HumanMessage('Hello hooked storage provider!'));
      saveHistory(agent);
      expect(mockSessions.save).toHaveBeenCalledWith('hooked-session', expect.any(Array));
      expect(savedSessions.get('hooked-session')).toHaveLength(1);

      // 3. listSessions routes to customProvider.sessions.list
      const list = listSessions(agent);
      expect(mockSessions.list).toHaveBeenCalled();
      expect(list.some((s) => s.name === 'hooked-session')).toBe(true);

      // 4. loadSession routes to customProvider.sessions.load
      savedSessions.set('another-session', [new HumanMessage('Other turn')]);
      const loaded = await loadSession(agent, 'another-session');
      expect(loaded).toBe(true);
      expect(mockSessions.load).toHaveBeenCalledWith('another-session');
      expect(agent.sessionName).toBe('another-session');
      expect(agent.context.state.messages[0].content).toBe('Other turn');

      // 5. listCheckpoints routes to customProvider.checkpoints.listSnapshots
      const snapshots = await listCheckpoints(agent);
      expect(mockCheckpoints.listSnapshots).toHaveBeenCalledWith('another-session', 20);
      expect(snapshots.some((s) => s.id === 'snap-alpha')).toBe(true);

      // 6. Branching inherits parent storageProvider
      const branched = new ChatAgent(agent.config, undefined, [], { parent: agent as any });
      expect(branched.storageProvider).toBe(customProvider);
    });
  });
});
