import * as fs from 'fs';
import * as path from 'path';
import { BaseMessage } from '@langchain/core/messages';
import { SessionMeta } from '../../types/session.js';
import { deserializeMessages, serializeMessages } from './messageSerializer.js';
import {
  getFlexCrewDbPath,
  getProjectStoreDir,
  getSessionsDir,
} from '../../paths/flexcrewPaths.js';
import { sessionModeForName } from '../../utils/sessionNames.js';
import { openFlexCrewDatabase, isSqliteAvailable } from '../../db/sqliteDatabase.js';
import type { SqliteDatabase } from '../../db/sqliteLoader.js';
import { ensureProjectDataMigrated } from './sessionMigrator.js';
import { normalizeSessionTitle } from './sessionTitle.js';

export { normalizeSessionTitle, MAX_SESSION_TITLE_LENGTH } from './sessionTitle.js';

import { TableRepository } from '../../db/orm.js';

type SessionRow = { id: number; name: string; title?: string | null; mode: string; created_at: string; updated_at: string; message_count: number };

type MessageRow = {
  id?: number;
  session_id: number;
  seq: number;
  type: string;
  content_json: string;
  name: string | null;
  tool_calls_json: string | null;
  tool_call_id: string | null;
  additional_kwargs_json: string | null;
  created_at: string;
};
type StoreMetaRow = { key: string; value: string };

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
      const dbPath = getFlexCrewDbPath(this.projectRoot);
      this.db = openFlexCrewDatabase(dbPath);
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

  private get sessionsRepo(): TableRepository<SessionRow> {
    return new TableRepository<SessionRow>(this.db as any, 'sessions');
  }

  private get messagesRepo(): TableRepository<MessageRow> {
    return new TableRepository<MessageRow>(this.db as any, 'messages');
  }

  private get metaRepo(): TableRepository<StoreMetaRow> {
    return new TableRepository<StoreMetaRow>(this.db as any, 'store_meta');
  }

  private saveSqlite(name: string, messages: BaseMessage[]): void {
    const db = this.db!;
    const serialized = serializeMessages(messages);
    const now = new Date().toISOString();
    const mode = sessionModeForName(name);

    const tx = db.transaction(() => {
      this.sessionsRepo.upsert(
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

      const session = this.sessionsRepo.findOne({ name });
      if (!session) return;

      this.messagesRepo.delete({ session_id: session.id });

      const messageRecords: MessageRow[] = serialized.map((msg, seq) => ({
        session_id: session.id,
        seq,
        type: msg.type,
        content_json: JSON.stringify(msg.content),
        name: msg.name ?? null,
        tool_calls_json: msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
        tool_call_id: msg.tool_call_id ?? null,
        additional_kwargs_json: msg.additional_kwargs ? JSON.stringify(msg.additional_kwargs) : null,
        created_at: now,
      }));

      for (const rec of messageRecords) {
        this.messagesRepo.insert(rec);
      }

      this.metaRepo.upsert({ key: 'last_session', value: name }, 'key', ['value']);
    });

    tx();
  }

  private saveLegacy(name: string, messages: BaseMessage[]): void {
    this.ensureDir();
    const payload = {
      name,
      title: this.readLegacyTitle(name),
      updatedAt: new Date().toISOString(),
      messages: serializeMessages(messages),
    };
    fs.writeFileSync(this.sessionPath(name), JSON.stringify(payload, null, 2), { encoding: 'utf-8' });
    fs.writeFileSync(this.lastSessionPath(), name, { encoding: 'utf-8' });
  }

  private readLegacyTitle(name: string): string | null {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath(name), { encoding: 'utf-8' }));
      return normalizeSessionTitle(parsed.title);
    } catch {
      return null;
    }
  }

  /**
   * Sets (or clears, when blank) the display title. Only the title changes: the session `name`,
   * its messages and checkpoints are untouched. If the chat has not been saved yet (a brand-new
   * chat with no messages), an empty session is created so the title is not lost; the first real
   * save keeps it. Returns false only for an invalid name or a storage failure.
   */
  setTitle(name: string, title: string | null | undefined): boolean {
    if (!name || !name.trim()) return false;
    const normalized = normalizeSessionTitle(title);
    if (this.useSqlite && this.db) {
      const now = new Date().toISOString();
      this.db.prepare(
        `INSERT INTO sessions (name, title, mode, created_at, updated_at, message_count)
         VALUES (@name, @title, @mode, @now, @now, 0)
         ON CONFLICT(name) DO UPDATE SET title = excluded.title`
      ).run({ name, title: normalized, mode: sessionModeForName(name), now });
      return true;
    }
    try {
      this.ensureDir();
      const filePath = this.sessionPath(name);
      const existing = fs.existsSync(filePath) ? JSON.parse(fs.readFileSync(filePath, { encoding: 'utf-8' })) : null;
      const payload = existing ?? { name, updatedAt: new Date().toISOString(), messages: [] };
      fs.writeFileSync(filePath, JSON.stringify({ ...payload, title: normalized }, null, 2), { encoding: 'utf-8' });
      return true;
    } catch {
      return false;
    }
  }

  load(name: string): BaseMessage[] | null {
    if (this.useSqlite && this.db) {
      return this.loadSqlite(name);
    }
    return this.loadLegacy(name);
  }

  private loadSqlite(name: string): BaseMessage[] | null {
    const session = this.sessionsRepo.findOne({ name });
    if (!session) return null;

    const rows = this.messagesRepo.find({
      where: { session_id: session.id },
      orderBy: 'seq ASC',
    });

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
      const rows = this.sessionsRepo.find({ orderBy: 'updated_at DESC' });

      return rows.map((row) => ({
        name: row.name,
        title: row.title ?? null,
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
          title: normalizeSessionTitle(parsed.title),
          updatedAt: parsed.updatedAt || '',
          messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
        });
      } catch {
        // skip corrupt files
      }
    }

    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  delete(name: string): boolean {
    if (this.useSqlite && this.db) {
      const session = this.sessionsRepo.findOne({ name });
      if (!session) return false;
      this.messagesRepo.delete({ session_id: session.id });
      this.sessionsRepo.delete({ id: session.id });
      return true;
    }
    const filePath = this.sessionPath(name);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  getLastSession(): string | null {
    return this.getLastSessionName();
  }

  getLastSessionName(): string | null {
    if (this.useSqlite && this.db) {
      const row = this.metaRepo.findOne({ key: 'last_session' });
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