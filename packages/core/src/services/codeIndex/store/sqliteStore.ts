import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadBetterSqlite3, type SqliteDatabase } from '../../../db/sqliteLoader.js';
import { normalizePathPrefix, symbolKeys } from '../search/query.js';
import type { CodeIndexStore, CodeSymbol, FileStamp, StoreChanges, SymbolFilters, SymbolQuery } from '../types.js';

/**
 * Bump when a parser reports different symbols for the same source (a new parser for a language,
 * changed kinds or ranges), symbol identity changes or the tables change: an existing cache is then
 * rebuilt, because unchanged files are otherwise never parsed again. 5: tree-sitter grammars for 13
 * languages. 6: file stamps and recorded problems. 7: one row per symbol with a search index,
 * stable ids, and a TypeScript parser that skips locals. 8: the names each file uses, and more
 * imports (require calls, Lua, Rust modules).
 */
const CACHE_VERSION = 9;

const SYMBOL_COLUMNS = 's.id, s.path, s.name, s.qualified_name, s.kind, s.category, s.language, s.parser, s.signature, s.start_offset, s.end_offset, s.line, s.end_line, s.exported, s.depth';
const TYPE_CATEGORIES = ['class', 'interface', 'enum', 'type'];
/** The trigram index matches pieces of three or more characters; shorter terms are looked for directly. */
const MIN_INDEXED_TERM = 3;

interface SymbolRow {
  id: string; path: string; name: string; qualified_name: string; kind: string; category: string; language: string; parser: string;
  signature: string; start_offset: number; end_offset: number; line: number; end_line: number; exported: number; depth: number;
}

interface FileRow { path: string; hash: string; size: number; mtime_ms: number; indexed_at: number; problem_reason: string | null; problem_detail: string | null }

const characters = (text: string): number => [...text].length;
const quoted = (term: string): string => `"${term.replace(/"/g, '""')}"`;

function toSymbol(row: SymbolRow): CodeSymbol {
  return {
    id: row.id, path: row.path, name: row.name, qualifiedName: row.qualified_name, kind: row.kind, category: row.category as CodeSymbol['category'],
    language: row.language, parser: row.parser as CodeSymbol['parser'], signature: row.signature, start: row.start_offset, end: row.end_offset,
    line: row.line, endLine: row.end_line, exported: row.exported === 1, depth: row.depth,
  };
}

export interface SqliteStoreOptions {
  /** Search with the trigram index (the default). Off, every search scans the symbols table. */
  trigram?: boolean;
}

/**
 * The index's cache: a dedicated database, so a failure never touches session or history
 * databases. Files and their symbols are separate tables, and a trigram full-text index over each
 * symbol's search keys finds the symbols that contain a piece of a name without reading the rest.
 * Nothing here needs the whole project in memory.
 */
/** The WHERE parts for the filters every search and listing share. */
function addFilterClauses(filters: SymbolFilters, where: string[], params: Record<string, string | number>): void {
    if (filters.categories) { where.push(`s.category IN (${filters.categories.map((_, i) => `@category${i}`).join(', ') || 'NULL'})`); filters.categories.forEach((value, i) => { params[`category${i}`] = value; }); }
    if (filters.languages) { where.push(`s.language IN (${filters.languages.map((_, i) => `@language${i}`).join(', ') || 'NULL'})`); filters.languages.forEach((value, i) => { params[`language${i}`] = value; }); }
    if (filters.exportedOnly) where.push('s.exported = 1');
    const prefix = filters.pathPrefix === undefined ? '' : normalizePathPrefix(filters.pathPrefix);
    if (prefix) {
      params.prefix = prefix; params.prefixSlash = prefix + '/'; params.prefixSlashLength = characters(prefix) + 1;
      where.push('(s.path = @prefix OR substr(s.path, 1, @prefixSlashLength) = @prefixSlash)');
    }
}

export class SqliteCodeIndexStore implements CodeIndexStore {
  private readonly db: SqliteDatabase;
  private readonly hasIndex: boolean;
  private readonly hasWords: boolean;
  private readonly searchWithIndex: boolean;
  /** Whether searches use the trigram index (false when it was switched off or this SQLite lacks it). */
  get usesIndex(): boolean { return this.searchWithIndex; }

  constructor(filename: string, options: SqliteStoreOptions = {}) {
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
    const Database = loadBetterSqlite3();
    this.db = new Database(filename);
    try {
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('busy_timeout = 5000');
      if (this.db.pragma('user_version', { simple: true }) !== CACHE_VERSION) this.createTables(options.trigram !== false);
      this.hasIndex = !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'symbol_keys'").get();
      this.hasWords = !!this.db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'file_words'").get();
      this.searchWithIndex = this.hasIndex && options.trigram !== false;
    } catch (error) {
      try { this.db.close(); } catch { /* Best-effort cleanup on failed init. */ }
      throw error;
    }
  }

  /** Replace whatever an older version left with empty tables. The trigram index is optional: an old SQLite without it still works, only slower. */
  private createTables(withIndex: boolean): void {
    this.db.transaction(() => {
      this.db.exec(`
        DROP TABLE IF EXISTS code_files; DROP TABLE IF EXISTS file_words; DROP TABLE IF EXISTS symbol_keys; DROP TABLE IF EXISTS symbols; DROP TABLE IF EXISTS files;
        CREATE TABLE files (path TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL, size INTEGER NOT NULL, mtime_ms REAL NOT NULL, indexed_at INTEGER NOT NULL, imports TEXT NOT NULL, problem_reason TEXT, problem_detail TEXT);
        CREATE TABLE symbols (
          sid INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, path TEXT NOT NULL, name TEXT NOT NULL, qualified_name TEXT NOT NULL, kind TEXT NOT NULL,
          category TEXT NOT NULL, language TEXT NOT NULL, parser TEXT NOT NULL, signature TEXT NOT NULL, start_offset INTEGER NOT NULL, end_offset INTEGER NOT NULL,
          line INTEGER NOT NULL, end_line INTEGER NOT NULL, exported INTEGER NOT NULL, depth INTEGER NOT NULL, name_key TEXT NOT NULL, keys TEXT NOT NULL);
        CREATE INDEX symbols_path ON symbols (path, start_offset);
        CREATE INDEX symbols_name ON symbols (name);`);
      if (withIndex) {
        try { this.db.exec("CREATE VIRTUAL TABLE symbol_keys USING fts5(keys, tokenize = 'trigram')"); }
        catch { /* This SQLite has no trigram tokenizer: searches scan instead. */ }
      }
      // One row per file holding every name it uses; `_` and `$` belong to a name, so `pause_queue` is one word.
      try { this.db.exec(`CREATE VIRTUAL TABLE file_words USING fts5(words, tokenize = "unicode61 tokenchars '_$'")`); }
      catch { /* No FTS5 at all: references fall back to the files that import the definition. */ }
      this.db.pragma(`user_version = ${CACHE_VERSION}`);
    })();
  }

  stamps(): FileStamp[] {
    return (this.db.prepare('SELECT path, hash, size, mtime_ms, indexed_at, problem_reason, problem_detail FROM files ORDER BY path').all() as FileRow[]).map(row => ({
      path: row.path, hash: row.hash, size: row.size, mtimeMs: row.mtime_ms, indexedAt: row.indexed_at,
      ...(row.problem_reason ? { problem: { reason: row.problem_reason as 'binary' | 'parse-failed', ...(row.problem_detail ? { detail: row.problem_detail } : {}) } } : {}),
    }));
  }

  importsOf(path: string): string[] | undefined {
    const row = this.db.prepare('SELECT imports FROM files WHERE path = ?').get(path) as { imports: string } | undefined;
    return row ? JSON.parse(row.imports) as string[] : undefined;
  }

  allImports(): Array<{ path: string; imports: string[] }> {
    return (this.db.prepare("SELECT path, imports FROM files WHERE imports != '[]' ORDER BY path").all() as Array<{ path: string; imports: string }>).map(row => ({ path: row.path, imports: JSON.parse(row.imports) as string[] }));
  }

  filesWithWord(word: string, limit: number): string[] | undefined {
    if (!this.hasWords) return undefined;
    const rows = this.db.prepare('SELECT path FROM files WHERE rowid IN (SELECT rowid FROM file_words WHERE file_words MATCH ?) ORDER BY path LIMIT ?').all(`"${word.replace(/"/g, '""')}"`, Math.max(1, limit)) as Array<{ path: string }>;
    return rows.map(row => row.path);
  }

  update(changes: StoreChanges): void {
    this.db.transaction(() => {
      const dropSymbols = this.db.prepare('DELETE FROM symbols WHERE path = ?');
      const dropIndexRows = this.hasIndex ? this.db.prepare('DELETE FROM symbol_keys WHERE rowid IN (SELECT sid FROM symbols WHERE path = ?)') : undefined;
      const drop = (path: string) => { dropIndexRows?.run(path); dropSymbols.run(path); };
      const deleteFile = this.db.prepare('DELETE FROM files WHERE path = ?');
      const rowOf = this.db.prepare('SELECT rowid FROM files WHERE path = ?');
      const dropWords = this.hasWords ? this.db.prepare('DELETE FROM file_words WHERE rowid = ?') : undefined;
      const forgetWords = (path: string) => { const row = rowOf.get(path) as { rowid: number } | undefined; if (row) dropWords?.run(row.rowid); };
      for (const path of changes.removals) { drop(path); forgetWords(path); deleteFile.run(path); }
      const restamp = this.db.prepare('UPDATE files SET hash = ?, size = ?, mtime_ms = ?, indexed_at = ?, problem_reason = ?, problem_detail = ? WHERE path = ?');
      for (const stamp of changes.restamps) restamp.run(stamp.hash, stamp.size, stamp.mtimeMs, stamp.indexedAt, stamp.problem?.reason ?? null, stamp.problem?.detail ?? null, stamp.path);
      // An upsert, not a replace: the file keeps its rowid, which is what its word row is filed under.
      const insertFile = this.db.prepare(`INSERT INTO files (path, hash, size, mtime_ms, indexed_at, imports, problem_reason, problem_detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(path) DO UPDATE SET hash = excluded.hash, size = excluded.size, mtime_ms = excluded.mtime_ms, indexed_at = excluded.indexed_at, imports = excluded.imports, problem_reason = excluded.problem_reason, problem_detail = excluded.problem_detail`);
      const insertWords = this.hasWords ? this.db.prepare('INSERT INTO file_words (rowid, words) VALUES (?, ?)') : undefined;
      const insertSymbol = this.db.prepare(`INSERT INTO symbols (id, path, name, qualified_name, kind, category, language, parser, signature, start_offset, end_offset, line, end_line, exported, depth, name_key, keys)
        VALUES (@id, @path, @name, @qualifiedName, @kind, @category, @language, @parser, @signature, @start, @end, @line, @endLine, @exported, @depth, @nameKey, @keys)`);
      const insertKeys = this.hasIndex ? this.db.prepare('INSERT INTO symbol_keys (rowid, keys) VALUES (?, ?)') : undefined;
      for (const file of changes.upserts) {
        drop(file.path);
        forgetWords(file.path);
        insertFile.run(file.path, file.hash, file.size, file.mtimeMs, file.indexedAt, JSON.stringify(file.imports), file.problem?.reason ?? null, file.problem?.detail ?? null);
        if (file.identifiers?.length) insertWords?.run((rowOf.get(file.path) as { rowid: number }).rowid, file.identifiers.join(' '));
        for (const symbol of file.symbols) {
          const { nameKey, keys } = symbolKeys(symbol);
          const result = insertSymbol.run({ ...symbol, exported: symbol.exported ? 1 : 0, nameKey, keys });
          insertKeys?.run(result.lastInsertRowid, keys);
        }
      }
    })();
  }

  search(query: SymbolQuery): CodeSymbol[] {
    if (!query.terms.length) return [];
    const phrase = query.terms.join('');
    const where: string[] = [];
    const params: Record<string, string | number> = { phrase, phraseLength: characters(phrase), limit: Math.max(1, query.limit) };
    const indexed = (term: string) => this.searchWithIndex && characters(term) >= MIN_INDEXED_TERM;
    const scan = (term: string, index: number) => { params[`term${index}`] = term; return `instr(s.keys, @term${index}) > 0`; };
    if (query.mode === 'all') {
      const long = query.terms.filter(indexed);
      if (long.length) { params.match = long.map(quoted).join(' AND '); where.push('s.sid IN (SELECT rowid FROM symbol_keys WHERE symbol_keys MATCH @match)'); }
      query.terms.forEach((term, index) => { if (!indexed(term)) where.push(scan(term, index)); });
    } else if (query.terms.every(indexed)) {
      params.match = query.terms.map(quoted).join(' OR ');
      where.push('s.sid IN (SELECT rowid FROM symbol_keys WHERE symbol_keys MATCH @match)');
    } else {
      where.push(`(${query.terms.map(scan).join(' OR ')})`);
    }
    addFilterClauses(query, where, params);
    const sql = `SELECT ${SYMBOL_COLUMNS} FROM symbols s WHERE ${where.join(' AND ')}
      ORDER BY CASE WHEN s.name_key = @phrase THEN 0 WHEN substr(s.name_key, 1, @phraseLength) = @phrase THEN 1 ELSE 2 END, length(s.name_key), s.id LIMIT @limit`;
    return (this.db.prepare(sql).all(params) as SymbolRow[]).map(toSymbol);
  }

  list(filters: SymbolFilters, offset: number, limit: number): { symbols: CodeSymbol[]; total: number } {
    const where: string[] = [];
    const params: Record<string, string | number> = {};
    addFilterClauses(filters, where, params);
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = (this.db.prepare(`SELECT COUNT(*) AS count FROM symbols s ${clause}`).get(params) as { count: number }).count;
    const rows = this.db.prepare(`SELECT ${SYMBOL_COLUMNS} FROM symbols s ${clause} ORDER BY s.path, s.start_offset, s.id LIMIT @limit OFFSET @offset`)
      .all({ ...params, limit: Math.max(1, limit), offset: Math.max(0, offset) }) as SymbolRow[];
    return { symbols: rows.map(toSymbol), total };
  }

  symbolById(id: string): CodeSymbol | undefined {
    const row = this.db.prepare(`SELECT ${SYMBOL_COLUMNS} FROM symbols s WHERE s.id = ?`).get(id) as SymbolRow | undefined;
    return row ? toSymbol(row) : undefined;
  }

  symbolsOf(path: string): CodeSymbol[] {
    return (this.db.prepare(`SELECT ${SYMBOL_COLUMNS} FROM symbols s WHERE s.path = ? ORDER BY s.start_offset, s.end_offset DESC, s.id`).all(path) as SymbolRow[]).map(toSymbol);
  }

  typesNamed(names: readonly string[], limit?: number): CodeSymbol[] {
    const capped = names.slice(0, 200);
    if (!capped.length) return [];
    const marks = capped.map(() => '?').join(', ');
    const categories = TYPE_CATEGORIES.map(() => '?').join(', ');
    const limitClause = limit !== undefined ? ' LIMIT ?' : '';
    const args: Array<string | number> = [...capped, ...TYPE_CATEGORIES, ...(limit !== undefined ? [Math.max(1, limit)] : [])];
    return (this.db.prepare(`SELECT ${SYMBOL_COLUMNS} FROM symbols s WHERE s.name IN (${marks}) AND s.category IN (${categories}) ORDER BY s.path, s.start_offset, s.id${limitClause}`).all(...args) as SymbolRow[]).map(toSymbol);
  }

  testFilesFor(stem: string, limit: number): string[] {
    // GLOB is case-sensitive, like the name comparison below; its own symbols are escaped.
    const glob = stem.replace(/[*?[]/g, character => `[${character}]`);
    const rows = this.db.prepare("SELECT path FROM files WHERE path GLOB ? OR path GLOB ? OR path GLOB ? OR path GLOB ? ORDER BY path")
      .all(`${glob}.test.*`, `${glob}.spec.*`, `*/${glob}.test.*`, `*/${glob}.spec.*`) as Array<{ path: string }>;
    return rows.map(row => row.path).filter(path => { const name = path.slice(path.lastIndexOf('/') + 1); return name.startsWith(`${stem}.test.`) || name.startsWith(`${stem}.spec.`); }).slice(0, limit);
  }

  symbolCount(): number {
    return (this.db.prepare('SELECT COUNT(*) AS count FROM symbols').get() as { count: number }).count;
  }

  languageStats(): Array<{ language: string; parser: CodeSymbol['parser']; symbols: number }> {
    return (this.db.prepare('SELECT language, parser, COUNT(*) AS symbols FROM symbols GROUP BY language, parser ORDER BY language, parser').all() as Array<{ language: string; parser: string; symbols: number }>)
      .map(row => ({ language: row.language, parser: row.parser as CodeSymbol['parser'], symbols: row.symbols }));
  }

  close(): void { this.db.close(); }
}

