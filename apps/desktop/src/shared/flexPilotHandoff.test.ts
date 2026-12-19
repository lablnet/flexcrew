import { describe, expect, it } from 'vitest';
import { MAX_HANDOFF_CHARS, parseHandoffPrompt } from './flexPilotHandoff.js';

describe('a Flex Pilot task handed to a chat', () => {
  it('takes only a non-empty string within the limit', () => {
    expect(parseHandoffPrompt('  Continue: open Notes  ')).toBe('Continue: open Notes');
    for (const bad of [null, 7, '', '   ', ['x'], 'x'.repeat(MAX_HANDOFF_CHARS + 1)]) expect(parseHandoffPrompt(bad)).toBeNull();
  });
});
