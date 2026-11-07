import { describe, expect, it } from 'vitest';
import { publicMessages, ShareService } from '../../src/apps/chats/service/shareService.js';
import type { StoredMessage } from '../../src/apps/chats/model/chatModel.js';

const msg = (over: Partial<StoredMessage>): StoredMessage => ({ id: 'm', role: 'user', content: 'hi', timestamp: '2026-01-01T00:00:00Z', ...over });

describe('publicMessages', () => {
  it('keeps only the words of the conversation and drops internals', () => {
    const out = publicMessages([
      msg({ id: '1', role: 'user', content: 'hello', modelText: 'secret inlined file', attachments: [{ id: 'a', name: 'x.txt', kind: 'file', mimeType: 'text/plain', size: 1, storedPath: 'a' }] }),
      msg({ id: '2', role: 'activity', content: 'Read notes.md' }),
      msg({ id: '3', role: 'tool', content: 'file contents', kind: 'output' }),
      msg({ id: '4', role: 'assistant', content: 'answer', model: 'openai:gpt', usage: { input: 1, output: 2 } }),
      msg({ id: '5', role: 'assistant', content: '   ' }),
    ]);
    expect(out.map((m) => m.id)).toEqual(['1', '4']);
    expect(JSON.stringify(out)).not.toContain('secret inlined file');
    expect(Object.keys(out[0]!)).not.toContain('attachments');
  });
});

describe('ShareService.read', () => {
  it('treats a malformed token as not found without touching the database', async () => {
    const db = { query: () => { throw new Error('should not query'); } } as never;
    await expect(new ShareService(db, {} as never).read('short')).rejects.toMatchObject({ statusCode: 404 });
  });
});
