import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Run the same import against the JSON-file fallback used when SQLite is unavailable (CLI, plain Node).
const sqlite = vi.hoisted(() => ({ available: true }));
vi.mock('../../../src/db/sqliteDatabase.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/db/sqliteDatabase.js')>();
  return { ...actual, isSqliteAvailable: () => sqlite.available && actual.isSqliteAvailable() };
});

const { SessionStore } = await import('../../../src/services/session/sessionStore.js');
const { importChatExport, importedSessionName } = await import('../../../src/services/chatImport/importer.js');
const { parseChatExport } = await import('../../../src/services/chatImport/parse.js');
const { SqliteSessionAdapter } = await import('../../../src/services/storage/providers/sqlite/sqliteProvider.js');
const { claudeTextConversation } = await import('./fixtures.js');

const roots: string[] = [];
const closers: Array<{ close(): void }> = [];
afterEach(() => {
  sqlite.available = true;
  closers.splice(0).forEach((item) => item.close());
  roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
});
const tempRoot = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-import-storage-'));
  roots.push(root);
  return root;
};
const parsed = () => parseChatExport([{ path: 'c.json', text: JSON.stringify([claudeTextConversation]) }]);
const name = importedSessionName('claude', 'c-1');

describe.each([['SQLite', true], ['JSON files', false]])('imported chats in %s storage', (_label, useSqlite) => {
  it('keep stable message ids, original dates and titles, and never overwrite', async () => {
    sqlite.available = useSqlite as boolean;
    const store = new SessionStore(tempRoot());
    closers.push(store);
    const adapter = { importSession: store.importSession.bind(store), hasSession: store.has.bind(store) };
    expect(await importChatExport(parsed(), adapter)).toMatchObject({ imported: 1 });
    const messages = store.load(name)!;
    expect(messages.map((message) => message.id)).toEqual([`${name}:0`, `${name}:1`]);
    expect(store.list()[0]).toMatchObject({ name, title: 'Budget help', updatedAt: '2026-03-01T10:05:00.000Z', messageCount: 2 });
    expect(await importChatExport(parsed(), adapter)).toMatchObject({ imported: 0, skipped: 1 });
    expect(store.importSession(name, messages, { title: 'Other', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' })).toBe(false);
    expect(store.list()[0].title).toBe('Budget help');
  });
});

describe('JSON file fallback', () => {
  it('leaves no temporary files behind', async () => {
    sqlite.available = false;
    const root = tempRoot();
    const store = new SessionStore(root);
    store.importSession(name, [], { title: 'x', createdAt: '', updatedAt: '' });
    await importChatExport(parsed(), { importSession: store.importSession.bind(store), hasSession: store.has.bind(store) });
    const files = fs.readdirSync(root, { recursive: true }).map(String);
    expect(files.some((file) => file.endsWith('.tmp'))).toBe(false);
  });
});

describe('ordinary saves after an import', () => {
  it('keep the imported message ids, so editing and versions still work', async () => {
    const adapter = new SqliteSessionAdapter(tempRoot());
    closers.push(adapter);
    await importChatExport(parsed(), adapter);
    const messages = adapter.load(name)!;
    adapter.save(name, messages);
    expect(adapter.load(name)!.map((message) => message.id)).toEqual([`${name}:0`, `${name}:1`]);
  });
});
