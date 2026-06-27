import type { Migration } from '../../migrator.js';

/** Adds an optional user-chosen display title to sessions. `name` stays the stable identity key. */
export const v3SessionTitles: Migration = {
  version: 3,
  name: 'session_titles',
  up(db) {
    const columns = db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
    // Guard so re-running against a database that already has the column is harmless.
    if (!columns.some(column => column.name === 'title')) {
      db.exec(`ALTER TABLE sessions ADD COLUMN title TEXT;`);
    }
  },
};
