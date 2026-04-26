import * as fs from 'fs';
import * as path from 'path';
import { BaseMessage } from '@langchain/core/messages';
import { SessionMeta } from '../../types/session.js';
import { deserializeMessages, serializeMessages } from './messageSerializer.js';
import {
  getAgentbuildDbPath,
  getProjectStoreDir,
  getSessionsDir,
} from '../../paths/agentbuildPaths.js';
import { sessionModeForName } from '../../utils/sessionNames.js';
import { openAgentbuildDatabase, isSqliteAvailable } from './sqliteDatabase.js';
import type { SqliteDatabase } from './sqliteLoader.js';
import { ensureProjectDataMigrated } from './sessionMigrator.js';

type SessionRow = { id: number; name: string; updated_at: string; message_count: number };
type MessageRow = {
  type: string;
  content_json: string;
  name: string | null;
  tool_calls_json: string | null;
  tool_call_id: string | null;
  additional_kwargs_json: string | null;
};

export class SessionStore {
  private projectRoot: string;
  private db: SqliteDatabase | null = null;
  private legacyRoot: string;
  private useSqlite = true;

  constructor(projectRoot: string) {
    this.projectRoot = path.resolve(projectRoot);
    this.legacyRoot = getSessionsDir(this.projectRoot);
    this.initStorage();
  }

  private initStorage(): void {
    if (!isSqliteAvailable()) {
      this.useSqlite = false;
      return;
    }

    try {
      const dbPath = getAgentbuildDbPath(this.projectRoot);
      this.db = openAgentbuildDatabase(dbPath);
      ensureProjectDataMigrated(this.projectRoot);
    } catch {
      this.db = null;
      this.useSqlite = false;
    }
  }

  private sessionPath(name: string): string {
    const safe = name.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.legacyRoot, `${safe}.json`);
  }

  private lastSessionPath(): string {
    return path.join(getProjectStoreDir(this.projectRoot), 'last_session.txt');
  }

  ensureDir(): void {
    if (!this.useSqlite) {
      if (!fs.existsSync(this.legacyRoot)) {
        fs.mkdirSync(this.legacyRoot, { recursive: true });
      }
    }
  }

  save(name: string, messages: BaseMessage[]): void {
    if (this.useSqlite && this.db) {
      this.saveSqlite(name, messages);
      return;
    }
    this.saveLegacy(name, messages);
  }

  private saveSqlite(name: string, messages: BaseMessage[]): void {
    const db = this.db!;
    const serialized = serializeMessages(messages);
    const now = new Date().toISOString();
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

    const setMeta = db.prepare(`
      INSERT INTO store_meta (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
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

      setMeta.run('last_session', name);
    });

    tx();
  }

  private saveLegacy(name: string, messages: BaseMessage[]): void {
    this.ensureDir();
    const payload = {
      name,
      updatedAt: new Date().toISOString(),
      messages: serializeMessages(messages),
    };
    fs.writeFileSync(this.sessionPath(name), JSON.stringify(payload, null, 2), { encoding: 'utf-8' });
    fs.writeFileSync(this.lastSessionPath(), name, { encoding: 'utf-8' });
  }

  load(name: string): BaseMessage[] | null {
    if (this.useSqlite && this.db) {
      return this.loadSqlite(name);
    }
    return this.loadLegacy(name);
  }

  private loadSqlite(name: string): BaseMessage[] | null {
    const db = this.db!;
    const session = db
      .prepare('SELECT id FROM sessions WHERE name = ?')
      .get(name) as { id: number } | undefined;
    if (!session) return null;

    const rows = db
      .prepare(
        `SELECT type, content_json, name, tool_calls_json, tool_call_id, additional_kwargs_json
         FROM messages WHERE session_id = ? ORDER BY seq ASC`
      )
      .all(session.id) as MessageRow[];

    if (rows.length === 0) return [];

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

  private loadLegacy(name: string): BaseMessage[] | null {
    const filePath = this.sessionPath(name);
    if (!fs.existsSync(filePath)) return null;

    try {
      const raw = fs.readFileSync(filePath, { encoding: 'utf-8' });
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed.messages)) return null;
      return deserializeMessages(parsed.messages);
    } catch {
      return null;
    }
  }

  list(): SessionMeta[] {
    if (this.useSqlite && this.db) {
      const rows = this.db
        .prepare(
          `SELECT name, updated_at, message_count FROM sessions ORDER BY updated_at DESC`
        )
        .all() as SessionRow[];

      return rows.map((row) => ({
        name: row.name,
        updatedAt: row.updated_at,
        messageCount: row.message_count,
      }));
    }
    return this.listLegacy();
  }

  private listLegacy(): SessionMeta[] {
    this.ensureDir();
    const files = fs.readdirSync(this.legacyRoot).filter((f) => f.endsWith('.json'));
    const out: SessionMeta[] = [];

    for (const file of files) {
      try {
        const raw = fs.readFileSync(path.join(this.legacyRoot, file), { encoding: 'utf-8' });
        const parsed = JSON.parse(raw);
        out.push({
          name: parsed.name || file.replace('.json', ''),
          updatedAt: parsed.updatedAt || '',
          messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
        });
      } catch {
        // skip corrupt files
      }
    }

    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getLastSessionName(): string | null {
    if (this.useSqlite && this.db) {
      const row = this.db
        .prepare('SELECT value FROM store_meta WHERE key = ?')
        .get('last_session') as { value: string } | undefined;
      return row?.value?.trim() || null;
    }

    const p = this.lastSessionPath();
    if (!fs.existsSync(p)) return null;
    try {
      return fs.readFileSync(p, { encoding: 'utf-8' }).trim() || null;
    } catch {
      return null;
    }
  }

  /** Close the database connection (for scripts / shutdown). */
  close(): void {
    this.db?.close();
    this.db = null;
  }
}