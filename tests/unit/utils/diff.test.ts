import { describe, it, expect } from 'vitest';
import { unifiedDiff, previewEdit } from '../../../src/utils/diff.js';

describe('unifiedDiff', () => {
  it('produces a unified diff between two strings', () => {
    const diff = unifiedDiff('alpha\nbeta', 'alpha\ngamma', 'a/file.ts', 'b/file.ts');
    expect(diff).toContain('a/file.ts');
    expect(diff).toContain('b/file.ts');
    expect(diff).toContain('-beta');
    expect(diff).toContain('+gamma');
    expect(diff).not.toContain('Index:');
    expect(diff).not.toContain('===');
  });

  it('returns empty diff body for identical strings', () => {
    const diff = unifiedDiff('same', 'same');
    expect(diff).not.toContain('-same');
    expect(diff).not.toContain('+same');
  });

  it('uses default file names when not provided', () => {
    const diff = unifiedDiff('a', 'b');
    expect(diff).toContain('before');
    expect(diff).toContain('after');
    expect(diff).toContain('-a');
    expect(diff).toContain('+b');
  });
});

describe('previewEdit', () => {
  it('returns no-changes marker for identical content', () => {
    expect(previewEdit('unchanged', 'unchanged', 'src/foo.ts')).toBe('[no changes]');
  });

  it('wraps diff with file paths', () => {
    const preview = previewEdit('old', 'new', 'src/bar.ts');
    expect(preview).toContain('a/src/bar.ts');
    expect(preview).toContain('b/src/bar.ts');
    expect(preview).toContain('-old');
    expect(preview).toContain('+new');
  });
});