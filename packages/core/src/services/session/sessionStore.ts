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
import { emptyBranchStore, sanitizeBranchStore, type BranchStore } from './conversationBranches.js';
import {
  collectSearchHits, collectSearchHitsFromContent, DEFAULT_SEARCH_LIMIT, hasNonAscii, likePatternForJsonContent,
  narrowingTerm, normalizeSearchQuery, SEARCH_ROW_CAP,
} from './sessionSearch.js';
import type { ImportedSessionMeta, SerializedMessage, SessionSearchHit } from '../../types/session.js';

export { normalizeSessionTitle, MAX_SESSION_TITLE_LENGTH } from './sessionTitle.js';

import { TableRepository } from '../../db/orm.js';

type SessionRow = { id: number; name: string; title?: string | null; pinned?: number; archived?: number; branches_json?: string | null; mode: string; created_at: string; updated_at: string; message_count: number };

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

/** The stored row for one serialized message; shared by ordinary saves and imports so both store the same data. */
function toMessageRow(sessionId: number, msg: SerializedMessage, seq: number, createdAt: string): MessageRow {
  return {
    session_id: sessionId,
    seq,
    type: msg.type,
    content_json: JSON.stringify(msg.content),
    name: msg.name ?? null,
    tool_calls_json: msg.tool_calls ? JSON.stringify(msg.tool_calls) : null,
    tool_call_id: msg.tool_call_id ?? null,
    additional_kwargs_json: msg.additional_kwargs ? JSON.stringify(msg.additional_kwargs) : null,
    created_at: createdAt,
  };
}

const INSERT_MESSAGE_SQL = `INSERT INTO messages (session_id, seq, type, content_json, name, tool_calls_json, tool_call_id, additional_kwargs_json, created_at)
  VALUES (@session_id, @seq, @type, @content_json, @name, @tool_calls_json, @tool_call_id, @additional_kwargs_json, @created_at)`;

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

      const messageRecords = serialized.map((msg, seq) => toMessageRow(session.id, msg, seq, now));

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
      ...this.readLegacyMeta(name),
      updatedAt: new Date().toISOString(),
      messages: serializeMessages(messages),
    };
    fs.writeFileSync(this.sessionPath(name), JSON.stringify(payload, null, 2), { encoding: 'utf-8' });
    fs.writeFileSync(this.lastSessionPath(), name, { encoding: 'utf-8' });
  }

  /** User-chosen metadata that must survive a re-save of the conversation (JSON fallback only). */
  private readLegacyMeta(name: string): { title: string | null; pinned: boolean; archived: boolean; branches?: BranchStore } {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath(name), { encoding: 'utf-8' }));
      const branches = sanitizeBranchStore(parsed.branches);
      return { title: normalizeSessionTitle(parsed.title), pinned: parsed.pinned === true, archived: parsed.archived === true, ...(branches.forks.length ? { branches } : {}) };
    } catch {
      return { title: null, pinned: false, archived: false };
    }
  }

  /**
   * The chat's edited-message versions. Empty (no forks) for chats that were never edited, and for
   * any stored value that is malformed: bad data can never break loading the conversation.
   */
  getBranches(name: string): BranchStore {
    if (this.useSqlite && this.db) {
      const row = this.sessionsRepo.findOne({ name });
      if (!row?.branches_json) return emptyBranchStore();
      try { return sanitizeBranchStore(JSON.parse(row.branches_json)); } catch { return emptyBranchStore(); }
    }
    try {
      return sanitizeBranchStore(JSON.parse(fs.readFileSync(this.sessionPath(name), { encoding: 'utf-8' })).branches);
    } catch {
      return emptyBranchStore();
    }
  }

  /**
   * Saves the transcript and its branch store together, so a crash can never leave them disagreeing
   * (for example an old tail both live and stored). An empty store clears the column.
   */
  saveBranched(name: string, messages: BaseMessage[], branches: BranchStore): void {
    const stored = branches.forks.length > 0 ? JSON.stringify(branches) : null;
    if (this.useSqlite && this.db) {
      const db = this.db;
      // saveSqlite opens its own transaction; nested inside this one it becomes a savepoint.
      db.transaction(() => {
        this.saveSqlite(name, messages);
        db.prepare('UPDATE sessions SET branches_json = ? WHERE name = ?').run(stored, name);
      })();
      return;
    }
    this.ensureDir();
    // Keep the chat's title/pin/archive flags; the branch store is replaced by the value given.
    const { branches: _previous, ...meta } = this.readLegacyMeta(name);
    const payload = {
      name,
      ...meta,
      updatedAt: new Date().toISOString(),
      messages: serializeMessages(messages),
      ...(stored ? { branches } : {}),
    };
    fs.writeFileSync(this.sessionPath(name), JSON.stringify(payload, null, 2), { encoding: 'utf-8' });
    fs.writeFileSync(this.lastSessionPath(), name, { encoding: 'utf-8' });
  }

  /**
   * Pins or unpins an existing chat. Returns false when the chat does not exist.
   * Only the flag changes; messages, title and identity are untouched.
   */
  setPinned(name: string, pinned: boolean): boolean {
    return this.setFlag(name, 'pinned', pinned);
  }

  /** Archives or restores an existing chat (hidden from the main list, never deleted). */
  setArchived(name: string, archived: boolean): boolean {
    return this.setFlag(name, 'archived', archived);
  }

  private setFlag(name: string, flag: 'pinned' | 'archived', value: boolean): boolean {
    if (!name) return false;
    if (this.useSqlite && this.db) {
      // `flag` is one of two literals above, never user input, so interpolating the column is safe.
      const result = this.db.prepare(`UPDATE sessions SET ${flag} = ? WHERE name = ?`).run(value ? 1 : 0, name);
      return Number(result.changes) > 0;
    }
    const filePath = this.sessionPath(name);
    if (!fs.existsSync(filePath)) return false;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, { encoding: 'utf-8' }));
      fs.writeFileSync(filePath, JSON.stringify({ ...parsed, [flag]: value }, null, 2), { encoding: 'utf-8' });
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Finds chats whose human/assistant messages contain `query` (case-insensitive), newest first,
   * one hit per chat with a short excerpt. Tool output and system messages are not searched.
   */
  search(query: string, limit = DEFAULT_SEARCH_LIMIT): SessionSearchHit[] {
    const q = normalizeSearchQuery(query);
    if (!q) return [];
    if (this.useSqlite && this.db) {
      const term = narrowingTerm(q);
      // LIKE only folds ASCII case, so a non-ASCII term skips the SQL filter and is matched in
      // JavaScript over the most recent rows (bounded by SEARCH_ROW_CAP).
      const narrow = !hasNonAscii(term);
      const rows = this.db.prepare(
        `SELECT s.name AS name, m.content_json AS content_json
         FROM messages m JOIN sessions s ON s.id = m.session_id
         WHERE m.type IN ('human', 'ai')${narrow ? " AND m.content_json LIKE ? ESCAPE '\\'" : ''}
         ORDER BY s.updated_at DESC, m.seq ASC
         LIMIT ?`
      ).all(...(narrow ? [likePatternForJsonContent(term), SEARCH_ROW_CAP] : [SEARCH_ROW_CAP])) as Array<{ name: string; content_json: string }>;
      return collectSearchHits(rows, q, limit);
    }
    return this.searchLegacy(q, limit);
  }

  /** JSON-file fallback: scans decoded messages directly (no re-encoding), newest chat first, bounded. */
  private searchLegacy(query: string, limit: number): SessionSearchHit[] {
    this.ensureDir();
    function* messages(self: SessionStore) {
      let scanned = 0;
      for (const meta of self.listLegacy()) {
        for (const item of self.loadLegacyRaw(meta.name)) {
          if (item.type !== 'human' && item.type !== 'ai') continue;
          if (++scanned > SEARCH_ROW_CAP) return;
          yield { name: meta.name, content: item.content };
        }
      }
    }
    return collectSearchHitsFromContent(messages(this), query, limit);
  }

  private loadLegacyRaw(name: string): Array<{ type: string; content: unknown }> {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.sessionPath(name), { encoding: 'utf-8' }));
      return Array.isArray(parsed.messages) ? parsed.messages : [];
    } catch {
      return [];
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
        pinned: !!row.pinned,
        archived: !!row.archived,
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
          pinned: parsed.pinned === true,
          archived: parsed.archived === true,
          updatedAt: parsed.updatedAt || '',
          messageCount: Array.isArray(parsed.messages) ? parsed.messages.length : 0,
        });
      } catch {
        // skip corrupt files
      }
    }

    return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /**
   * Store a chat brought in from another app, with its own title and dates. Never replaces an
   * existing chat: returns false when `name` is taken, so importing the same export twice adds
   * nothing. Messages, title and dates are written in one transaction. Does not change the
   * "last session" pointer, since the user did not open the chat.
   */
  importSession(name: string, messages: BaseMessage[], meta: ImportedSessionMeta): boolean {
    if (!name || !messages.length) return false;
    const serialized = serializeMessages(messages);
    const title = normalizeSessionTitle(meta.title);
    if (this.useSqlite && this.db) {
      const insert = this.db.transaction((): boolean => {
        if (this.sessionsRepo.findOne({ name })) return false;
        this.sessionsRepo.insert({ name, title, mode: sessionModeForName(name), created_at: meta.createdAt, updated_at: meta.updatedAt, message_count: serialized.length } as SessionRow);
        const session = this.sessionsRepo.findOne({ name });
        if (!session) return false;
        // One prepared statement for every row: an imported chat can have thousands of messages.
        const insertMessage = this.db!.prepare(INSERT_MESSAGE_SQL);
        serialized.forEach((msg, seq) => insertMessage.run(toMessageRow(session.id, msg, seq, meta.messageTimes?.[seq] ?? meta.createdAt)));
        return true;
      });
      return insert();
    }
    this.ensureDir();
    const filePath = this.sessionPath(name);
    if (fs.existsSync(filePath)) return false;
    // Write a temporary file first and then link it into place: a crash mid-write leaves no
    // truncated chat behind, and linking fails if the name was taken meanwhile (no overwrite).
    const temporary = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    try {
      fs.writeFileSync(temporary, JSON.stringify({ name, title, pinned: false, archived: false, createdAt: meta.createdAt, updatedAt: meta.updatedAt, messages: serialized }, null, 2), { encoding: 'utf-8', flag: 'wx' });
      fs.linkSync(temporary, filePath);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw error;
    } finally {
      fs.rmSync(temporary, { force: true });
    }
  }

  /** True when a chat with this name is stored. */
  has(name: string): boolean {
    if (this.useSqlite && this.db) return !!this.sessionsRepo.findOne({ name });
    return fs.existsSync(this.sessionPath(name));
  }

  delete(name: string): boolean {
    if (this.useSqlite && this.db) {
      // One transaction: a failure part-way must not leave messages without a session (or the reverse).
      const removeSession = this.db.transaction((): boolean => {
        const session = this.sessionsRepo.findOne({ name });
        if (!session) return false;
        this.messagesRepo.delete({ session_id: session.id });
        this.sessionsRepo.delete({ id: session.id });
        // Don't leave the 'last session' pointer aimed at a chat that no longer exists.
        if (this.metaRepo.findOne({ key: 'last_session' })?.value === name) this.metaRepo.delete({ key: 'last_session' });
        return true;
      });
      return removeSession();
    }
    const filePath = this.sessionPath(name);
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
        if (this.getLastSessionName() === name) fs.rmSync(this.lastSessionPath(), { force: true });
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