import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isInsidePath } from '../../src/utils/isInsidePath.js';

describe('isInsidePath', () => {
  const p = path.posix;
  it('accepts children, including a name that starts with two dots', () => {
    expect(isInsidePath(p, '/r', '/r/a/b')).toBe(true);
    expect(isInsidePath(p, '/r', '/r/..foo')).toBe(true);
  });
  it('refuses parents, siblings with the same prefix and other roots', () => {
    for (const other of ['/', '/x', '/r/..', '/r/../x', '/rr', '/rr/a']) expect(isInsidePath(p, '/r', other)).toBe(false);
  });
  it('treats the root itself as inside only when asked', () => {
    expect(isInsidePath(p, '/r', '/r')).toBe(false);
    expect(isInsidePath(p, '/r', '/r', { allowEqual: true })).toBe(true);
  });
  it('follows the rules of the path API it is given', () => {
    expect(isInsidePath(path.win32, 'C:\\r', 'C:\\r\\a')).toBe(true);
    expect(isInsidePath(path.win32, 'C:\\r', 'D:\\r\\a')).toBe(false);
  });
});
