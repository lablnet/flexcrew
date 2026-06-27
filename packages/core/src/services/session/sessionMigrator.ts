import * as fs from 'fs';
import * as path from 'path';
import { SerializedMessage } from '../../types/session.js';
import type { ScheduledTask, ScheduleRun } from '../../types/schedule.js';
import { getFlexCrewDbPath, getFlexCrewHome, getProjectStoreDir, getSessionsDir } from '../../paths/flexcrewPaths.js';
import { sessionModeForName } from '../../utils/sessionNames.js';
import { openFlexCrewDatabase } from '../../db/sqliteDatabase.js';
import type { SqliteDatabase } from '../../db/sqliteLoader.js';
import { deserializeMessages, serializeMessages } from './messageSerializer.js';
import { BaseMessage } from '@langchain/core/messages';
import {
  appendScheduleRunSqlite,
  normalizeTask,
  saveScheduleSqlite,
} from '../schedule/scheduleSqlite.js';
import { TableRepository } from '../../db/orm.js';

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

  const sessionsRepo = new TableRepository<any>(db as any, 'sessions');
  const messagesRepo = new TableRepository<any>(db as any, 'messages');

  const tx = db.transaction(() => {
    sessionsRepo.upsert(
      {
        name,
        mode,
        created_at: now,
        updated_at: now,
        message_count: serialized.length,
      },
      'name',
      ['mode', 'updated_at', 'message_count']
    );

    const row = sessionsRepo.findOne({ name });
    if (!row) return;

    messagesRepo.delete({ session_id: row.id });

    for (let seq = 0; seq < serialized.length; seq++) {
      const msg = serialized[seq];
      messagesRepo.insert({
        session_id: row.id,
        seq,
        type: msg.type,
        content_json: JSON.stringify(msg.content),
        name: msg.name ?? null,
        tool_calls_json: msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
        tool_call_id: msg.tool_call_id ?? null,
        additional_kwargs_json: msg.additional_kwargs ? JSON.stringify(msg.additional_kwargs) : null,
        created_at: now,
      });
    }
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

  const existingCount = new TableRepository<any>(db as any, 'sessions').count();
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
        new TableRepository<any>(db as any, 'store_meta').upsert(
          { key: 'last_session', value: last },
          'key',
          ['value']
        );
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

  const coworkRepo = new TableRepository<any>(db as any, 'cowork_projects');
  const existingCount = coworkRepo.count();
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

    const now = new Date().toISOString();
    for (const project of projects) {
      coworkRepo.upsert(
        {
          id: project.id,
          name: project.name,
          workspace_path: project.workspacePath ?? null,
          instructions: project.instructions ?? null,
          created_at: project.createdAt || now,
          updated_at: project.updatedAt || now,
          data_json: JSON.stringify(project),
        },
        'id'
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

  const existingCount = new TableRepository<any>(db as any, 'schedules').count();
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

  const existingCount = new TableRepository<any>(db as any, 'schedule_runs').count();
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
  const dbPath = getFlexCrewDbPath(resolved);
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
    db = openFlexCrewDatabase(dbPath);
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
    return result;
  }

  try {
    migrateSessions(db, resolved, force, result);
    migrateCoworkProjects(db, resolved, force, result);
    migrateSchedules(db, resolved, force, result);
    migrateScheduleRuns(db, resolved, force, result);
  } finally {
    // This connection is private to the migration; leaving it open kept the file locked on Windows.
    db.close();
  }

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

/** Migrate all registered project stores under ~/.flexcrew/projects/. */
export function migrateAllProjectsToSqlite(options?: {
  force?: boolean;
  home?: string;
}): MigrationResult[] {
  const root = options?.home ? path.resolve(options.home) : getFlexCrewHome();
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