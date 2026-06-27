import type { Migration } from '../../migrator.js';

/** Adds the per-chat store of edited-message versions (see conversationBranches.ts). Null for chats with no edits. */
export const v5SessionBranches: Migration = {
  version: 5,
  name: 'session_branches',
  up(db) {
    const columns = db.prepare(`PRAGMA table_info(sessions)`).all() as Array<{ name: string }>;
    // Guarded so re-running against a database that already has the column is harmless.
    if (!columns.some(column => column.name === 'branches_json')) {
      db.exec(`ALTER TABLE sessions ADD COLUMN branches_json TEXT;`);
    }
  },
};
