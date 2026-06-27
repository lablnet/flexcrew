import type { Migration } from '../../migrator.js';

/** Adds per-chat pin and archive flags. Both default to off, so existing chats are unaffected. */
export const v4SessionPinArchive: Migration = {
  version: 4,
  name: 'session_pin_archive',
  up(db) {
    const columns = new Set((db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>).map(c => c.name));
    // Guarded so re-running against a database that already has a column is harmless.
    if (!columns.has('pinned')) db.exec(`ALTER TABLE sessions ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;`);
    if (!columns.has('archived')) db.exec(`ALTER TABLE sessions ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;`);
  },
};
