import { describe, expect, it } from 'vitest';
import { turnChangesAsPatch } from '../../../src/services/timeline/turnPatch.js';

describe('turn patch', () => {
  it('writes git-style headers for edited, added and deleted files', () => {
    const patch = turnChangesAsPatch([
      { path: 'a.txt', status: 'modified', before: 'one\ntwo\n', after: 'one\n2\n' },
      { path: 'new.txt', status: 'added', before: null, after: 'hello\n' },
      { path: 'gone.txt', status: 'deleted', before: 'bye\n', after: null },
    ]);
    expect(patch).toContain('--- a/a.txt\n+++ b/a.txt');
    expect(patch).toContain('--- /dev/null\n+++ b/new.txt');
    expect(patch).toContain('--- a/gone.txt\n+++ /dev/null');
    expect(patch).toContain('-two');
    expect(patch).toContain('+2');
    expect(patch).toContain('+hello');
    expect(turnChangesAsPatch([])).toBe('');
  });
});
