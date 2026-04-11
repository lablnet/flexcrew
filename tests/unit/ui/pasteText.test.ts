import { describe, it, expect } from 'vitest';
import { insertTextAtCursor, sanitizePastedText } from '../../../src/ui/utils/pasteText.js';

describe('pasteText', () => {
  it('sanitizes control characters but keeps newlines', () => {
    expect(sanitizePastedText('hello\r\nworld\x07')).toBe('hello\nworld');
  });

  it('inserts pasted text at the cursor', () => {
    const result = insertTextAtCursor('abef', 2, 'cd');
    expect(result).toEqual({ value: 'abcdef', cursorPosition: 4 });
  });
});