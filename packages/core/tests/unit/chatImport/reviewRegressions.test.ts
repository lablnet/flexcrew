import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { readExportFiles } from '../../../src/services/chatImport/archive.js';
import { CHAT_IMPORT_LIMITS, EARLIER_MESSAGES_NOTE } from '../../../src/services/chatImport/limits.js';
import { parseChatExport } from '../../../src/services/chatImport/parse.js';

const json = (value: unknown) => [{ path: 'conversations.json', text: JSON.stringify(value) }];
const one = (value: unknown) => parseChatExport(json([value])).conversations[0];
const gptNode = (id: string, parent: string | null, message: Record<string, unknown> | null) => ({ id, parent, children: [], message });
const gpt = (nodes: Array<ReturnType<typeof gptNode>>) => ({
  id: 'g', title: 'T', current_node: nodes.at(-1)!.id, mapping: Object.fromEntries(nodes.map((node) => [node.id, node])),
});
const text = (role: string, value: string, extra: Record<string, unknown> = {}) => ({ author: { role }, content: { content_type: 'text', parts: [value] }, ...extra });

describe('Claude content the first version dropped', () => {
  it('keeps artifacts as a titled code block and removes the unsupported-block placeholder', () => {
    const conversation = one({ uuid: 'c', name: 'Code', chat_messages: [
      { sender: 'human', text: 'Write a sort', content: [{ type: 'text', text: 'Write a sort' }] },
      { sender: 'assistant', text: 'Here it is.\n\nThis block is not supported on your current device yet.', content: [
        { type: 'text', text: 'Here it is.' },
        { type: 'tool_use', name: 'artifacts', input: { title: 'sort.py', language: 'python', content: 'print(sorted([3, 1]))' } },
        { type: 'tool_use', name: 'web_search', input: { query: 'x' } },
      ] },
      { sender: 'assistant', text: 'This block is not supported on your current device yet.', content: [] },
    ] });
    expect(conversation.messages[1].text).toBe('Here it is.\n\nArtifact: sort.py\n\n```python\nprint(sorted([3, 1]))\n```');
  });

  it('keeps pasted text (attachments without a name) and cuts long extracts', () => {
    const conversation = one({ uuid: 'c', chat_messages: [
      { sender: 'human', text: 'fix this', attachments: [{ file_name: '', extracted_content: 'def f(): pass' }, { file_name: 'big.txt', extracted_content: 'y'.repeat(CHAT_IMPORT_LIMITS.maxAttachmentChars + 5) }], files: [{ file_name: 'photo.png' }] },
      { sender: 'assistant', text: 'ok' },
    ] });
    const message = conversation.messages[0].text;
    expect(message).toContain('[Pasted text]\ndef f(): pass');
    expect(message).toContain('[Attached: big.txt]');
    expect(message).toContain('[shortened during import]');
    expect(message).toContain('[Attached in Claude, not included: photo.png]');
  });

  it('follows current_leaf_message_uuid when the export names it', () => {
    const conversation = one({ uuid: 'c', current_leaf_message_uuid: 'a1', chat_messages: [
      { uuid: 'u', parent_message_uuid: 'root', sender: 'human', text: 'q', created_at: '2026-01-01T00:00:00Z' },
      { uuid: 'a1', parent_message_uuid: 'u', sender: 'assistant', text: 'chosen', created_at: '2026-01-01T00:01:00Z' },
      { uuid: 'a2', parent_message_uuid: 'u', sender: 'assistant', text: 'newer retry', created_at: '2026-01-01T00:02:00Z' },
    ] });
    expect(conversation.messages.map((message) => message.text)).toEqual(['q', 'chosen']);
  });
});

describe('ChatGPT content the first version mishandled', () => {
  it('removes web citation markers', () => {
    const conversation = one(gpt([
      gptNode('u', null, text('user', 'news?')),
      gptNode('a', 'u', text('assistant', 'Rain today citeturn0search3 and tomorrow 【13†source】.')),
    ]));
    expect(conversation.messages[1].text).toBe('Rain today  and tomorrow .');
  });

  it('keeps canvas documents the assistant created', () => {
    const conversation = one(gpt([
      gptNode('u', null, text('user', 'draft an email')),
      gptNode('c', 'u', { author: { role: 'assistant' }, recipient: 'canmore.create_textdoc', content: { content_type: 'code', text: JSON.stringify({ name: 'Email', type: 'document', content: 'Dear team,' }) } }),
      gptNode('a', 'c', text('assistant', 'Done, see the canvas.')),
    ]));
    expect(conversation.messages[1].text).toBe('Canvas: Email\n\nDear team,\n\nDone, see the canvas.');
  });

  it('always starts the history with a user turn', () => {
    const conversation = one(gpt([
      gptNode('u', null, { author: { role: 'user' }, content: { content_type: 'audio_transcription' } }),
      gptNode('a', 'u', text('assistant', 'Hello!')),
    ]));
    expect(conversation.messages.map((message) => [message.role, message.text])).toEqual([['user', EARLIER_MESSAGES_NOTE], ['assistant', 'Hello!']]);
    const long = Array.from({ length: CHAT_IMPORT_LIMITS.maxMessagesPerConversation + 1 }, (_, index) => gptNode(`n${index}`, index ? `n${index - 1}` : null, text(index % 2 ? 'assistant' : 'user', `m${index}`)));
    const trimmed = one(gpt(long));
    expect(trimmed.messages[0]).toMatchObject({ role: 'user', text: EARLIER_MESSAGES_NOTE });
    expect(trimmed.messages).toHaveLength(CHAT_IMPORT_LIMITS.maxMessagesPerConversation);
  });
});

describe('archive reading', () => {
  it('accepts a zipped conversations file that starts with a byte-order mark', async () => {
    const zip = new JSZip();
    zip.file('conversations.json', '﻿[]');
    const [file] = await readExportFiles('export.zip', await zip.generateAsync({ type: 'uint8array' }));
    expect(file.text).toBe('[]');
  });

  it('counts the total size in bytes, so multi-byte text cannot exceed the cap', async () => {
    const zip = new JSZip();
    zip.file('conversations-000.json', '会'.repeat(30));
    zip.file('conversations-001.json', '会'.repeat(30));
    const bytes = await zip.generateAsync({ type: 'uint8array' });
    // Each file is 90 bytes but only 30 characters; together they pass a character count but not a byte count.
    await expect(readExportFiles('export.zip', bytes, { maxFileBytes: 10_000, maxEntryBytes: 100, maxTotalBytes: 150, maxEntries: 5 })).rejects.toThrow(/too large/);
  });
});
