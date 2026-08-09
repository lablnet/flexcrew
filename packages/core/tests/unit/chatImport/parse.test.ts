import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { readExportFiles } from '../../../src/services/chatImport/archive.js';
import { CHAT_IMPORT_LIMITS } from '../../../src/services/chatImport/limits.js';
import { parseChatExport } from '../../../src/services/chatImport/parse.js';
import {
  chatgptConversation, chatgptEmptyConversation, chatgptFolderRecord, claudeBlocksConversation, claudeTextConversation,
} from './fixtures.js';

const now = () => new Date('2026-11-26T12:00:00Z');
const json = (value: unknown) => [{ path: 'conversations.json', text: JSON.stringify(value) }];

describe('ChatGPT exports', () => {
  it('imports the branch the user last saw, without hidden, tool or reasoning steps', () => {
    const parsed = parseChatExport(json([chatgptConversation, chatgptFolderRecord, chatgptEmptyConversation]), now);
    expect(parsed.source).toBe('chatgpt');
    expect(parsed.emptyConversations).toBe(1);
    const [conversation] = parsed.conversations;
    expect(conversation).toMatchObject({
      source: 'chatgpt', sourceId: 'conv-1', title: 'Trip to Hunza',
      createdAt: '2024-03-09T16:00:00.500Z', updatedAt: '2024-03-09T16:15:00.250Z',
    });
    expect(conversation.messages.map((message) => [message.role, message.text])).toEqual([
      ['user', 'Plan a 5 day trip to Hunza'],
      ['assistant', 'Day 1: Karimabad.'],
      ['user', '[Image not included in import]\nIs this the fort?'],
      ['assistant', 'Yes, that is Baltit Fort.'],
    ]);
    expect(parsed.notes.join(' ')).toMatch(/version you last saw/);
  });

  it('falls back to the newest leaf when current_node is missing, and survives a parent cycle', () => {
    const broken = { ...chatgptConversation, id: 'conv-2', conversation_id: undefined, current_node: 'missing' };
    const [conversation] = parseChatExport(json([broken]), now).conversations;
    expect(conversation.sourceId).toBe('conv-2');
    expect(conversation.messages.at(-1)?.text).toBe('Yes, that is Baltit Fort.');
    const cyclic = { id: 'conv-3', title: 'Loop', current_node: 'b', mapping: {
      a: { parent: 'b', children: ['b'], message: { author: { role: 'user' }, content: { content_type: 'text', parts: ['hi'] } } },
      b: { parent: 'a', children: ['a'], message: { author: { role: 'assistant' }, content: { content_type: 'text', parts: ['hello'] } } },
    } };
    expect(parseChatExport(json([cyclic]), now).conversations[0].messages).toHaveLength(2);
  });

  it('merges split assistant turns and dedupes a conversation repeated across shards', () => {
    const files = [
      { path: 'conversations-000.json', text: JSON.stringify([chatgptConversation]) },
      { path: 'conversations-001.json', text: JSON.stringify([chatgptConversation]) },
    ];
    expect(parseChatExport(files, now).conversations).toHaveLength(1);
  });
});

describe('Claude exports', () => {
  it('reads plain text and content blocks, follows the newest branch and keeps only attachment names', () => {
    const parsed = parseChatExport(json([claudeTextConversation, claudeBlocksConversation]), now);
    expect(parsed.source).toBe('claude');
    const [budget, haiku] = parsed.conversations;
    expect(budget.messages[0].text).toBe('Help me budget\n\n[Attached in Claude, not included: bank.csv]');
    expect(JSON.stringify(budget)).not.toContain('secret rows');
    expect(haiku.title).toBe('Write a haiku about rain');
    expect(haiku.messages.map((message) => message.text)).toEqual(['Write a haiku about rain', 'Soft rain on tin roofs']);
    expect(parsed.notes.join(' ')).toMatch(/do not include files/);
  });
});

describe('untrusted input', () => {
  it('refuses files that are not a ChatGPT or Claude export, or mix both', () => {
    expect(() => parseChatExport([{ path: 'conversations.json', text: '{not json' }], now)).toThrow(/not valid JSON/);
    expect(() => parseChatExport(json({ a: 1 }), now)).toThrow(/not a list/);
    expect(() => parseChatExport(json([{ hello: 'world' }]), now)).toThrow(/not a ChatGPT or Claude export/);
    expect(() => parseChatExport(json([chatgptConversation, claudeTextConversation]), now)).toThrow(/mixes/);
    expect(() => parseChatExport(json([chatgptEmptyConversation]), now)).toThrow(/No conversations with messages/);
  });

  it('cuts very long messages and titles instead of failing', () => {
    const long = { ...claudeTextConversation, name: 'T'.repeat(500), chat_messages: [{ sender: 'human', text: 'x'.repeat(CHAT_IMPORT_LIMITS.maxMessageChars + 10) }] };
    const [conversation] = parseChatExport(json([long]), now).conversations;
    expect(conversation.title).toHaveLength(CHAT_IMPORT_LIMITS.maxTitleChars);
    expect(conversation.messages[0].text).toMatch(/shortened during import\]$/);
  });

  it('ignores unknown roles and nonsense dates', () => {
    const odd = { ...claudeTextConversation, created_at: 'yesterday', updated_at: 12, chat_messages: [{ sender: 'system', text: 'x' }, { sender: 'human', text: 'hi', created_at: '1600-01-01' }] };
    const [conversation] = parseChatExport(json([odd]), now).conversations;
    expect(conversation.messages).toEqual([{ role: 'user', text: 'hi', createdAt: undefined }]);
    expect(conversation.createdAt).toBe('2026-11-26T12:00:00.000Z');
  });
});

describe('readExportFiles', () => {
  const zip = async (files: Record<string, string>) => {
    const archive = new JSZip();
    for (const [name, text] of Object.entries(files)) archive.file(name, text);
    return archive.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  };

  it('reads sharded and nested conversation files and nothing else', async () => {
    const bytes = await zip({
      'conversations-001.json': '[2]', 'conversations-000.json': '[1]', 'export/conversations.json': '[3]',
      'chat.html': '<html>', 'user.json': '{}', '__MACOSX/conversations.json': 'junk', 'file-abc-photo.png': 'png',
    });
    const files = await readExportFiles('export.zip', bytes);
    expect(files.map((file) => file.path)).toEqual(['conversations-000.json', 'conversations-001.json', 'export/conversations.json']);
  });

  it('accepts an extracted conversations.json', async () => {
    const files = await readExportFiles('conversations.json', new TextEncoder().encode('[]'));
    expect(files).toEqual([{ path: 'conversations.json', text: '[]' }]);
  });

  it('stops decompressing an entry that grows past the limit', async () => {
    const bytes = await zip({ 'conversations.json': 'x'.repeat(5_000_000) });
    expect(bytes.byteLength).toBeLessThan(100_000);
    await expect(readExportFiles('bomb.zip', bytes, { maxFileBytes: 1_000_000, maxEntryBytes: 1_000_000, maxTotalBytes: 1_000_000, maxEntries: 5 })).rejects.toThrow(/too large/);
  });

  it('explains zips without conversations, damaged zips and oversized files', async () => {
    await expect(readExportFiles('photos.zip', await zip({ 'a.png': 'x' }))).rejects.toThrow(/No conversations/);
    const damaged = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
    await expect(readExportFiles('bad.zip', damaged)).rejects.toThrow(/could not be opened/);
    await expect(readExportFiles('big.json', new Uint8Array(20), { maxFileBytes: 10, maxEntryBytes: 10, maxTotalBytes: 10, maxEntries: 1 })).rejects.toThrow(/larger than/);
  });
});
