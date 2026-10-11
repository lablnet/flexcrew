import type { CodeIndexStore, IndexedFile } from '../../../src/services/codeIndex/types.js';

/** A store that keeps its rows in memory, for tests of the service that do not need SQLite. */
export class MemoryStore implements CodeIndexStore {
  rows: IndexedFile[] = [];
  files() { return structuredClone(this.rows); }
  replace(rows: IndexedFile[]) { this.rows = structuredClone(rows); }
  update(upserts: IndexedFile[], removals: string[]) {
    const byPath = new Map(this.rows.map(row => [row.path, row]));
    for (const path of removals) byPath.delete(path);
    for (const file of upserts) byPath.set(file.path, structuredClone(file));
    this.rows = [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  }
  close() {}
}
