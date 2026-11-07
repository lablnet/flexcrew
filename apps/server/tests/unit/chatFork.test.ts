import { describe, expect, it } from 'vitest';
import { ChatService } from '../../src/apps/chats/service/chatService.js';

describe('ChatService.fork', () => {
  it('treats a chat that is not the user\'s as missing', async () => {
    const service = new ChatService({ query: async () => [], transaction: async () => { throw new Error('must not start'); } } as never);
    await expect(service.fork('u', 'c', '00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({ statusCode: 404 });
  });
});
