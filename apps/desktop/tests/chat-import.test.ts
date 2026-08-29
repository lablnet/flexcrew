import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ChatImportPreview, ParsedChatExport } from '@flexcrew/core/types/chatImport.js';
import { PendingChatImports } from '../src/main/chatImport/pendingImports.js';
import { chatsToImport, EXPORT_STEPS, previewSummary, resultMessage } from '../src/renderer/src/lib/chatImportView.js';

const parsed: ParsedChatExport = { source: 'claude', conversations: [], emptyConversations: 0, notes: [] };
const preview = (fields: Partial<ChatImportPreview> = {}): ChatImportPreview => ({
  token: 't', fileName: 'export.zip', source: 'chatgpt', conversationCount: 12, messageCount: 340, alreadyImported: 0, emptyConversations: 0,
  firstDate: '2024-01-05', lastDate: '2026-11-20', sampleTitles: [], notes: [], ...fields,
});

test('a previewed export can be imported once, only with its own token', () => {
  const pending = new PendingChatImports();
  const token = pending.hold(parsed, 'export.zip');
  assert.throws(() => pending.take('someone-else'), /Choose the export file again/);
  assert.throws(() => pending.take({ token }), /Choose the export file again/);
  assert.equal(pending.take(token).fileName, 'export.zip');
  assert.throws(() => pending.take(token), /Choose the export file again/);
});

test('choosing another file replaces the pending one, cancelling drops it, and previews expire', () => {
  let now = 0;
  const pending = new PendingChatImports(() => now);
  const first = pending.hold(parsed, 'a.zip');
  const second = pending.hold(parsed, 'b.zip');
  assert.throws(() => pending.take(first));
  pending.discard('not-it');
  pending.discard(second);
  assert.throws(() => pending.take(second));
  const third = pending.hold(parsed, 'c.zip');
  now += 31 * 60_000;
  assert.throws(() => pending.take(third), /expired/);
});

test('preview summary explains what will happen', () => {
  assert.deepEqual(previewSummary(preview()), [
    'ChatGPT export with 12 chats and 340 messages from 2024-01-05 to 2026-11-20.',
    '12 chats will be added to Chat.',
  ]);
  assert.deepEqual(previewSummary(preview({ conversationCount: 1, messageCount: 1, alreadyImported: 1, emptyConversations: 2, firstDate: '2026-01-01', lastDate: '2026-01-01' })), [
    'ChatGPT export with 1 chat and 1 message from 2026-01-01.',
    '1 chat was imported before and will be skipped.',
    '2 empty chats will be left out.',
    'Everything in this export is already imported.',
  ]);
  assert.equal(chatsToImport(preview({ alreadyImported: 12 })), 0);
});

test('result messages and export steps', () => {
  assert.equal(resultMessage({ imported: 3, skipped: 1, newestSession: 'x' }), 'Imported 3 chats into Chat. 1 chat already imported was skipped.');
  assert.equal(resultMessage({ imported: 0, skipped: 4, newestSession: null }), 'Nothing new to import. These chats are already in FlexCrew.');
  assert.deepEqual(EXPORT_STEPS.map((entry) => entry.source), ['chatgpt', 'claude']);
});
