import { matchesFilters, selectCandidates } from '../search/query.js';
import type { CodeIndexStore, CodeSymbol, FileStamp, IndexedFile, StoreChanges, SymbolFilters, SymbolQuery } from '../types.js';

const stampOf = (file: IndexedFile): FileStamp => ({ path: file.path, hash: file.hash, size: file.size, mtimeMs: file.mtimeMs, indexedAt: file.indexedAt, ...(file.problem ? { problem: file.problem } : {}) });
const byStart = (a: CodeSymbol, b: CodeSymbol) => a.start - b.start || b.end - a.end || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const TYPE_CATEGORIES = ['class', 'interface', 'enum', 'type'];

/**
 * In-memory store implementing the `CodeIndexStore` port.
 * Used as the graceful fallback when native `better-sqlite3` is unavailable (e.g. plain Node CLI
 * when the addon is built for Electron) and as the reference store in unit tests.
 */
export class MemoryCodeIndexStore implements CodeIndexStore {
  private files = new Map<string, IndexedFile>();

  /** The stored files in path order, with their symbols. */
  get rows(): IndexedFile[] { return [...this.files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)); }

  stamps(): FileStamp[] { return this.rows.map(stampOf); }
  importsOf(path: string): string[] | undefined { return this.files.get(path)?.imports; }

  update(changes: StoreChanges): void {
    for (const path of changes.removals) this.files.delete(path);
    for (const stamp of changes.restamps) {
      const file = this.files.get(stamp.path);
      if (file) this.files.set(stamp.path, { ...file, ...stamp, problem: stamp.problem });
    }
    for (const file of changes.upserts) this.files.set(file.path, structuredClone(file));
  }

  search(query: SymbolQuery): CodeSymbol[] { return structuredClone(selectCandidates(this.rows.flatMap(file => file.symbols), query)); }
  allImports(): Array<{ path: string; imports: string[] }> { return this.rows.filter(file => file.imports.length).map(file => ({ path: file.path, imports: file.imports })); }

  filesWithWord(word: string, limit: number): string[] {
    const wanted = word.toLowerCase();
    return this.rows.filter(file => file.identifiers?.some(name => name.toLowerCase() === wanted)).map(file => file.path).slice(0, Math.max(1, limit));
  }

  list(filters: SymbolFilters, offset: number, limit: number): { symbols: CodeSymbol[]; total: number } {
    const all = this.rows.flatMap(file => [...file.symbols].sort(byStart)).filter(symbol => matchesFilters(symbol, filters));
    return { symbols: structuredClone(all.slice(Math.max(0, offset), Math.max(0, offset) + Math.max(1, limit))), total: all.length };
  }
  symbolById(id: string): CodeSymbol | undefined { return structuredClone(this.rows.flatMap(file => file.symbols).find(symbol => symbol.id === id)); }
  symbolsOf(path: string): CodeSymbol[] { return structuredClone([...(this.files.get(path)?.symbols ?? [])].sort(byStart)); }

  typesNamed(names: readonly string[], limit?: number): CodeSymbol[] {
    const matched = this.rows
      .flatMap(file => [...file.symbols].sort(byStart))
      .filter(symbol => names.includes(symbol.name) && TYPE_CATEGORIES.includes(symbol.category));
    return structuredClone(limit !== undefined ? matched.slice(0, Math.max(1, limit)) : matched);
  }

  testFilesFor(stem: string, limit: number): string[] {
    return this.rows.map(file => file.path).filter(path => { const name = path.slice(path.lastIndexOf('/') + 1); return name.startsWith(`${stem}.test.`) || name.startsWith(`${stem}.spec.`); }).slice(0, limit);
  }

  symbolCount(): number { return this.rows.reduce((sum, file) => sum + file.symbols.length, 0); }
  languageStats(): Array<{ language: string; parser: CodeSymbol['parser']; symbols: number }> {
    const counts = new Map<string, { language: string; parser: CodeSymbol['parser']; symbols: number }>();
    for (const symbol of this.rows.flatMap(file => file.symbols)) {
      const key = `${symbol.language}\0${symbol.parser}`;
      const entry = counts.get(key) ?? counts.set(key, { language: symbol.language, parser: symbol.parser, symbols: 0 }).get(key)!;
      entry.symbols++;
    }
    return [...counts.values()].sort((a, b) => (a.language < b.language ? -1 : a.language > b.language ? 1 : a.parser < b.parser ? -1 : 1));
  }

  close(): void {}
}
