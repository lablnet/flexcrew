import { describe, expect, it } from 'vitest';
import { reviewMessage } from './reviewComments.js';

describe('reviewMessage', () => {
  it('is empty without a comment', () => expect(reviewMessage('a.ts', '   ', 'x')).toBe(''));
  it('names the file and quotes the diff', () => {
    const text = reviewMessage('src/a.ts', 'Rename this', '-a\n+b');
    expect(text).toContain('`src/a.ts`');
    expect(text).toContain('Rename this');
    expect(text).toContain('```diff\n-a\n+b\n```');
  });
  it('uses a longer fence than any backtick run in the diff', () => {
    const text = reviewMessage('a.ts', 'hm', '+```js\n+x\n+```');
    expect(text).toContain('````diff');
    expect(text.trimEnd().endsWith('````')).toBe(true);
  });
  it('cuts long diffs', () => expect(reviewMessage('a.ts', 'c', 'x'.repeat(5000))).toContain('(diff cut)'));
});
