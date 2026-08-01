import { describe, expect, it } from 'vitest';
import { isStaleChat, requestedChat } from './openChatGuard.js';

describe('open chat guard', () => {
  it('accepts a missing name as "the open chat"', () => {
    expect(requestedChat(undefined)).toBeUndefined();
    expect(requestedChat(null)).toBeUndefined();
    expect(isStaleChat(undefined, 'chat-a')).toBe(false);
  });

  it('rejects names that are not short strings', () => {
    expect(() => requestedChat(5)).toThrow();
    expect(() => requestedChat('')).toThrow();
    expect(() => requestedChat('x'.repeat(256))).toThrow();
  });

  it('is stale only when a different chat is open', () => {
    expect(isStaleChat('chat-a', 'chat-a')).toBe(false);
    expect(isStaleChat('chat-a', 'chat-b')).toBe(true);
    expect(isStaleChat('chat-a', undefined)).toBe(true);
  });
});
