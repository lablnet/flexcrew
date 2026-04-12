import { describe, it, expect } from 'vitest';
import { insertTextAtCursor, sanitizePastedText } from '../../../src/ui/utils/pasteText.js';

describe('sanitizePastedText', () => {
  it('sanitizes control characters but keeps newlines', () => {
    expect(sanitizePastedText('hello\r\nworld\x07')).toBe('hello\nworld');
  });

  it('normalizes lone carriage returns', () => {
    expect(sanitizePastedText('line1\rline2')).toBe('line1\nline2');
  });

  it('strips null bytes and bell characters', () => {
    expect(sanitizePastedText('a\x00b\x07c')).toBe('abc');
  });

  it('preserves tabs and printable text', () => {
    expect(sanitizePastedText('tab\there\nok!')).toBe('tab\there\nok!');
  });
});

describe('insertTextAtCursor', () => {
  it('inserts pasted text at the cursor', () => {
    const result = insertTextAtCursor('abef', 2, 'cd');
    expect(result).toEqual({ value: 'abcdef', cursorPosition: 4 });
  });

  it('inserts at the start of the buffer', () => {
    const result = insertTextAtCursor('world', 0, 'hello ');
    expect(result).toEqual({ value: 'hello world', cursorPosition: 6 });
  });

  it('inserts at the end of the buffer', () => {
    const result = insertTextAtCursor('hello', 5, ' world');
    expect(result).toEqual({ value: 'hello world', cursorPosition: 11 });
  });

  it('handles empty insertion', () => {
    const result = insertTextAtCursor('unchanged', 3, '');
    expect(result).toEqual({ value: 'unchanged', cursorPosition: 3 });
  });
});