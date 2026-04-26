import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SerializedMessage } from '../../types/session.js';
import type { ScheduledTask, ScheduleRun } from '../../types/schedule.js';
import { getAgentbuildDbPath, getProjectStoreDir, getSessionsDir } from '../../paths/agentbuildPaths.js';
import { sessionModeForName } from '../../utils/sessionNames.js';
import { openAgentbuildDatabase } from './sqliteDatabase.js';
import type { SqliteDatabase } from './sqliteLoader.js';
import { deserializeMessages, serializeMessages } from './messageSerializer.js';
import { BaseMessage } from '@langchain/core/messages';
import {
  appendScheduleRunSqlite,
  normalizeTask,
  saveScheduleSqlite,
} from '../schedule/scheduleSqlite.js';

export interface MigrationResult {
  projectRoot: string;
  dbPath: string;
  sessionsImported: number;
  messagesImported: number;
  coworkProjectsImported: number;
  schedulesImported: number;
  scheduleRunsImported: number;
  skipped: boolean;
  error?: string;
}

const migratedRoots = new Set<string>();

interface JsonSessionFile {
  name?: string;
  updatedAt?: string;
  messages?: SerializedMessage[];
}

function readJsonSession(filePath: string): JsonSessionFile | null {
  try {
    return JSON.parse(fs.readFileSync(filePath, { encoding: 'utf-8' })) as JsonSessionFile;
  } catch {
    return null;
  }
}

function upsertSessionMessages(
  db: SqliteDatabase,
  name: string,
  messages: BaseMessage[],
  updatedAt?: string
): number {
  const serialized = serializeMessages(messages);
  const now = updatedAt || new Date().toISOString();
  const mode = sessionModeForName(name);

  const upsertSession = db.prepare(`
    INSERT INTO sessions (name, mode, created_at, updated_at, message_count)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET
      mode = excluded.mode,
      updated_at = excluded.updated_at,
      message_count = excluded.message_count
  `);

  const deleteMessages = db.prepare('DELETE FROM messages WHERE session_id = ?');
  const insertMessage = db.prepare(`
    INSERT INTO messages (
      session_id, seq, type, content_json, name, tool_calls_json,
      tool_call_id, additional_kwargs_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    upsertSession.run(name, mode, now, now, serialized.length);
    const row = db.prepare('SELECT id FROM sessions WHERE name = ?').get(name) as { id: number };
    deleteMessages.run(row.id);

    serialized.forEach((msg, seq) => {
      insertMessage.run(
        row.id,
        seq,
        msg.type,
        JSON.stringify(msg.content),
        msg.name ?? null,
        msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
        msg.tool_call_id ?? null,
        msg.additional_kwargs ? JSON.stringify(msg.additional_kwargs) : null,
        now
      );
    });
  });

  tx();
  return serialized.length;
}

function migrateSessions(
  db: SqliteDatabase,
  projectRoot: string,
  force: boolean,
  result: MigrationResult
): void {
  const sessionsDir = getSessionsDir(projectRoot);
  if (!fs.existsSync(sessionsDir)) return;

  const jsonFiles = fs.readdirSync(sessionsDir).filter((f) => f.endsWith('.json'));
  if (jsonFiles.length === 0) return;

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }
  ).count;
  if (existingCount > 0 && !force) return;

  for (const file of jsonFiles) {
    const parsed = readJsonSession(path.join(sessionsDir, file));
    if (!parsed?.messages?.length) continue;

    const name = parsed.name || file.replace(/\.json$/, '');
    const messages = deserializeMessages(parsed.messages);
    const count = upsertSessionMessages(db, name, messages, parsed.updatedAt);
    result.sessionsImported += 1;
    result.messagesImported += count;
  }

  const lastSessionPath = path.join(getProjectStoreDir(projectRoot), 'last_session.txt');
  if (fs.existsSync(lastSessionPath)) {
    try {
      const last = fs.readFileSync(lastSessionPath, { encoding: 'utf-8' }).trim();
      if (last) {
        db.prepare(
          'INSERT INTO store_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        ).run('last_session', last);
      }
    } catch {
      // ignore
    }
  }
}

function migrateCoworkProjects(
  db: SqliteDatabase,
  projectRoot: string,
  force: boolean,
  result: MigrationResult
): void {
  const indexPath = path.join(getProjectStoreDir(projectRoot), 'cowork', 'projects.json');
  if (!fs.existsSync(indexPath)) return;

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS count FROM cowork_projects').get() as { count: number }
  ).count;
  if (existingCount > 0 && !force) return;

  try {
    const projects = JSON.parse(fs.readFileSync(indexPath, { encoding: 'utf-8' })) as Array<{
      id: string;
      name: string;
      workspacePath?: string;
      instructions?: string;
      createdAt?: string;
      updatedAt?: string;
    }>;

    const upsert = db.prepare(`
      INSERT INTO cowork_projects (id, name, workspace_path, instructions, created_at, updated_at, data_json)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        workspace_path = excluded.workspace_path,
        instructions = excluded.instructions,
        updated_at = excluded.updated_at,
        data_json = excluded.data_json
    `);

    const now = new Date().toISOString();
    for (const project of projects) {
      upsert.run(
        project.id,
        project.name,
        project.workspacePath ?? null,
        project.instructions ?? null,
        project.createdAt || now,
        project.updatedAt || now,
        JSON.stringify(project)
      );
      result.coworkProjectsImported += 1;
    }
  } catch {
    // ignore corrupt cowork index
  }
}

function migrateSchedules(
  db: SqliteDatabase,
  projectRoot: string,
  force: boolean,
  result: MigrationResult
): void {
  const schedulesFile = path.join(getProjectStoreDir(projectRoot), 'schedules.json');
  if (!fs.existsSync(schedulesFile)) return;

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS count FROM schedules').get() as { count: number }
  ).count;
  if (existingCount > 0 && !force) return;

  try {
    const raw = JSON.parse(fs.readFileSync(schedulesFile, 'utf-8')) as Partial<ScheduledTask>[];
    for (const item of raw) {
      saveScheduleSqlite(db, normalizeTask(item));
      result.schedulesImported += 1;
    }
  } catch {
    // ignore corrupt schedules file
  }
}

function migrateScheduleRuns(
  db: SqliteDatabase,
  projectRoot: string,
  force: boolean,
  result: MigrationResult
): void {
  const runsRoot = path.join(getProjectStoreDir(projectRoot), 'schedule-runs');
  if (!fs.existsSync(runsRoot)) return;

  const existingCount = (
    db.prepare('SELECT COUNT(*) AS count FROM schedule_runs').get() as { count: number }
  ).count;
  if (existingCount > 0 && !force) return;

  const files = fs.readdirSync(runsRoot).filter((f) => f.endsWith('.json'));
  for (const file of files) {
    try {
      const runs = JSON.parse(fs.readFileSync(path.join(runsRoot, file), 'utf-8')) as ScheduleRun[];
      for (const run of runs) {
        appendScheduleRunSqlite(db, run);
        result.scheduleRunsImported += 1;
      }
    } catch {
      // skip corrupt run file
    }
  }
}

function hasLegacyData(projectRoot: string): boolean {
  const store = getProjectStoreDir(projectRoot);
  if (fs.existsSync(getSessionsDir(projectRoot))) {
    const sessions = fs.readdirSync(getSessionsDir(projectRoot)).filter((f) => f.endsWith('.json'));
    if (sessions.length > 0) return true;
  }
  if (fs.existsSync(path.join(store, 'schedules.json'))) return true;
  if (fs.existsSync(path.join(store, 'schedule-runs'))) return true;
  if (fs.existsSync(path.join(store, 'cowork', 'projects.json'))) return true;
  return false;
}

/**
 * Import all legacy JSON data into SQLite for one project store root.
 * Safe to call repeatedly — each data type migrates only when its table is empty.
 */
export function migrateProjectDataToSqlite(
  projectRoot: string,
  options?: { force?: boolean }
): MigrationResult {
  const resolved = path.resolve(projectRoot);
  const dbPath = getAgentbuildDbPath(resolved);
  const force = options?.force ?? false;

  const result: MigrationResult = {
    projectRoot: resolved,
    dbPath,
    sessionsImported: 0,
    messagesImported: 0,
    coworkProjectsImported: 0,
    schedulesImported: 0,
    scheduleRunsImported: 0,
    skipped: false,
  };

  if (!hasLegacyData(resolved) && !force) {
    result.skipped = true;
    return result;
  }

  let db: SqliteDatabase;
  try {
    db = openAgentbuildDatabase(dbPath);
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    return result;
  }

  migrateSessions(db, resolved, force, result);
  migrateCoworkProjects(db, resolved, force, result);
  migrateSchedules(db, resolved, force, result);
  migrateScheduleRuns(db, resolved, force, result);

  const imported =
    result.sessionsImported +
    result.coworkProjectsImported +
    result.schedulesImported +
    result.scheduleRunsImported;

  if (imported === 0 && !force) {
    result.skipped = true;
  }

  return result;
}

/** Run migration once per process for a project root (used by stores on first access). */
export function ensureProjectDataMigrated(projectRoot: string): void {
  const key = path.resolve(projectRoot);
  if (migratedRoots.has(key)) return;
  migratedRoots.add(key);
  migrateProjectDataToSqlite(key);
}

/** @deprecated Use migrateProjectDataToSqlite */
export function migrateProjectSessionsToSqlite(
  projectRoot: string,
  options?: { force?: boolean }
): MigrationResult {
  return migrateProjectDataToSqlite(projectRoot, options);
}

/** Migrate all registered project stores under ~/.agentbuild/projects/. */
export function migrateAllProjectsToSqlite(options?: {
  force?: boolean;
  home?: string;
}): MigrationResult[] {
  const fromEnv = options?.home ?? process.env.AGENTBUILD_HOME?.trim();
  const root = fromEnv ? path.resolve(fromEnv) : path.join(os.homedir(), '.agentbuild');
  const projectsDir = path.join(root, 'projects');

  if (!fs.existsSync(projectsDir)) return [];

  const results: MigrationResult[] = [];
  for (const entry of fs.readdirSync(projectsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const metaPath = path.join(projectsDir, entry.name, 'meta.json');
    if (!fs.existsSync(metaPath)) continue;

    try {
      const meta = JSON.parse(fs.readFileSync(metaPath, { encoding: 'utf-8' })) as {
        projectRoot?: string;
      };
      if (!meta.projectRoot) continue;
      results.push(migrateProjectDataToSqlite(meta.projectRoot, options));
    } catch {
      // skip corrupt meta
    }
  }

  return results;
}