import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildChatImportPreview, importChatExport, importedSessionName, importedSourceOf } from '../../../src/services/chatImport/importer.js';
import { parseChatExport } from '../../../src/services/chatImport/parse.js';
import { SqliteSessionAdapter } from '../../../src/services/storage/providers/sqlite/sqliteProvider.js';
import { filterSessionsForTab, sessionModeForName } from '../../../src/utils/sessionNames.js';
import { chatgptConversation, claudeBlocksConversation, claudeTextConversation } from './fixtures.js';

const roots: string[] = [];
const adapters: SqliteSessionAdapter[] = [];
afterEach(() => {
  adapters.splice(0).forEach((adapter) => adapter.close());
  roots.splice(0).forEach((root) => fs.rmSync(root, { recursive: true, force: true }));
});

function store() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-chat-import-'));
  roots.push(root);
  const adapter = new SqliteSessionAdapter(root);
  adapters.push(adapter);
  return adapter;
}

const parsedClaude = () => parseChatExport([{ path: 'conversations.json', text: JSON.stringify([claudeTextConversation, claudeBlocksConversation]) }]);

describe('importedSessionName', () => {
  it('is stable, safe and recognisably a Chat-tab session', () => {
    const name = importedSessionName('chatgpt', 'conv-1');
    expect(name).toBe(importedSessionName('chatgpt', 'conv-1'));
    expect(name).not.toBe(importedSessionName('claude', 'conv-1'));
    expect(name).toMatch(/^chat-import-chatgpt-[0-9a-f]{24}$/);
    expect(sessionModeForName(name)).toBe('chat');
    expect(filterSessionsForTab('chat', [{ name, updatedAt: '', messageCount: 1 }])).toHaveLength(1);
    expect(importedSourceOf(name)).toBe('chatgpt');
    expect(importedSourceOf('chat-123')).toBeNull();
  });
});

describe('importChatExport', () => {
  it('saves chats with their own titles and dates, and opens like any other chat', async () => {
    const sessions = store();
    const result = await importChatExport(parsedClaude(), sessions);
    expect(result).toMatchObject({ imported: 2, skipped: 0, newestSession: importedSessionName('claude', 'c-2') });
    const listed = sessions.list();
    expect(listed.map((meta) => [meta.title, meta.updatedAt, meta.messageCount])).toEqual([
      ['Write a haiku about rain', '2026-03-02T09:30:00.000Z', 2],
      ['Budget help', '2026-03-01T10:05:00.000Z', 2],
    ]);
    const messages = sessions.load(importedSessionName('claude', 'c-1'))!;
    expect(messages.map((message) => [message.getType(), message.content])).toEqual([
      ['human', 'Help me budget\n\n[Attached in Claude, not included: bank.csv]'],
      ['ai', 'Sure, start with income.'],
    ]);
    // Importing does not move the "last opened chat" pointer.
    expect(sessions.getLastSession()).toBeNull();
  });

  it('is idempotent: importing the same export again adds nothing and keeps user edits', async () => {
    const sessions = store();
    await importChatExport(parsedClaude(), sessions);
    const name = importedSessionName('claude', 'c-1');
    sessions.setTitle(name, 'My renamed chat');
    const again = await importChatExport(parsedClaude(), sessions);
    expect(again).toEqual({ imported: 0, skipped: 2, newestSession: null });
    expect(sessions.list().find((meta) => meta.name === name)?.title).toBe('My renamed chat');
    expect(sessions.list()).toHaveLength(2);
  });

  it('previews counts, dates and titles without message text, and counts earlier imports', async () => {
    const sessions = store();
    const parsed = parseChatExport([{ path: 'c.json', text: JSON.stringify([chatgptConversation]) }]);
    const before = await buildChatImportPreview(parsed, 'export.zip', 'token-1', sessions);
    expect(before).toMatchObject({ token: 'token-1', fileName: 'export.zip', source: 'chatgpt', conversationCount: 1, messageCount: 4, alreadyImported: 0, firstDate: '2024-03-09', lastDate: '2024-03-09', sampleTitles: ['Trip to Hunza'] });
    expect(JSON.stringify(before)).not.toContain('Karimabad');
    await importChatExport(parsed, sessions);
    expect((await buildChatImportPreview(parsed, 'export.zip', 'token-2', sessions)).alreadyImported).toBe(1);
  });

  it('refuses a storage backend that cannot import', async () => {
    await expect(importChatExport(parsedClaude(), {})).rejects.toThrow(/cannot import/);
  });
});
