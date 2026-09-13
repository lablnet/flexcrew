import { describe, expect, it } from 'vitest';
import { ensureWorktree } from '../../../src/services/worktree/ensureWorktree.js';

describe('ensureWorktree name', () => {
  it('refuses a path, a traversal and an option-looking name before touching Git', () => {
    for (const name of ['../escape', 'a/b', '-x', '--detach', 'a..b', 'x.lock', '', ' x', 'x'.repeat(101)]) {
      expect(() => ensureWorktree('/does/not/matter', name)).toThrow(/letters, digits/);
    }
  });
});
