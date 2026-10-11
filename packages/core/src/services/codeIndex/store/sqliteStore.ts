import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadBetterSqlite3, type SqliteDatabase } from '../../../db/sqliteLoader.js';
import type { CodeIndexStore, IndexedFile } from '../types.js';

/**
 * Bump when a parser reports different symbols for the same source (a new parser for a language,
 * changed kinds or ranges) or symbol identity changes: an existing cache is then rebuilt, because
 * unchanged files are otherwise never parsed again. 5: tree-sitter grammars for 13 languages.
 */
const CACHE_VERSION = 5;

/** Dedicated cache database: failure never changes session/history databases. */
export class SqliteCodeIndexStore implements CodeIndexStore {
  private readonly db: SqliteDatabase;

  constructor(filename: string) {
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    const Database = loadBetterSqlite3();
    this.db = new Database(filename);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('busy_timeout = 5000');
    if (this.db.pragma('user_version', { simple: true }) !== CACHE_VERSION) {
      this.db.transaction(() => this.db.exec(`DROP TABLE IF EXISTS code_files; CREATE TABLE code_files (path TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL, metadata TEXT NOT NULL); PRAGMA user_version = ${CACHE_VERSION}`))();
    }
  }

  files(): IndexedFile[] {
    return (this.db.prepare('SELECT path, hash, metadata FROM code_files ORDER BY path').all() as Array<{ path: string; hash: string; metadata: string }>).map(row => {
      const parsed = JSON.parse(row.metadata) as IndexedFile;
      if (!Array.isArray(parsed.symbols) || !Array.isArray(parsed.imports)) throw new Error('Invalid code index. Rebuild it in Settings.');
      return { path: row.path, hash: row.hash, symbols: parsed.symbols, imports: parsed.imports };
    });
  }

  replace(files: IndexedFile[]): void {
    this.db.transaction(() => {
      const keep = new Set(files.map(file => file.path));
      const remove = this.db.prepare('DELETE FROM code_files WHERE path = ?');
      for (const row of this.db.prepare('SELECT path FROM code_files').all() as Array<{ path: string }>) if (!keep.has(row.path)) remove.run(row.path);
      const insert = this.db.prepare('INSERT INTO code_files (path, hash, metadata) VALUES (?, ?, ?) ON CONFLICT(path) DO UPDATE SET hash=excluded.hash, metadata=excluded.metadata WHERE code_files.hash != excluded.hash');
      for (const file of files) insert.run(file.path, file.hash, JSON.stringify({ symbols: file.symbols, imports: file.imports }));
    })();
  }

  close(): void { this.db.close(); }
}
