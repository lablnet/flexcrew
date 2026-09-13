import { describe, expect, it } from 'vitest';
import { labelFromFirstMessage } from '../../../src/services/sessions/sessionDirectory.js';

const msg = (type: string, content: unknown) => ({ getType: () => type, content }) as never;

describe('labelFromFirstMessage', () => {
  it('uses the first user message and shortens it', () => {
    expect(labelFromFirstMessage([msg('ai', 'hi'), msg('human', 'Fix the login   bug')])).toBe('Fix the login bug');
    expect(labelFromFirstMessage([msg('human', 'x'.repeat(100))], 10)).toBe('xxxxxxxxx…');
  });
  it('skips slash commands and empty chats', () => {
    expect(labelFromFirstMessage([msg('human', '/context'), msg('human', 'Add tests')])).toBe('Add tests');
    expect(labelFromFirstMessage([])).toBeNull();
  });
  it('reads text parts of structured content', () => {
    expect(labelFromFirstMessage([msg('human', [{ type: 'text', text: 'Hello there' }])])).toBe('Hello there');
  });
});
