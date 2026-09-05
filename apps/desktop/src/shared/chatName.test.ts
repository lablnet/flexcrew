import { describe, expect, it } from 'vitest';
import { chatNameOrNull, parseChatName } from './chatName.js';

describe('chat names', () => {
  it('accepts text of bounded length and refuses anything else, naming what was wrong', () => {
    expect(parseChatName('code-123')).toBe('code-123');
    for (const bad of ['', 'x'.repeat(256), 5, null, undefined, {}]) expect(() => parseChatName(bad)).toThrow('Invalid chat name.');
    expect(() => parseChatName(5, 'session id')).toThrow('Invalid session id.');
    expect(chatNameOrNull('a')).toBe('a');
    expect(chatNameOrNull('')).toBeNull();
    expect(chatNameOrNull(7)).toBeNull();
  });
});
