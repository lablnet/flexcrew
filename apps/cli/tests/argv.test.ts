import { describe, expect, it } from 'vitest';
import { withoutLeadingSeparator } from '../src/argv.js';

describe('withoutLeadingSeparator', () => {
  it('drops the separator that pnpm hands on', () => {
    expect(withoutLeadingSeparator(['node', 'cli', '--', '-p', 'hi'])).toEqual(['node', 'cli', '-p', 'hi']);
  });

  it('keeps everything else, also a separator the user wrote', () => {
    expect(withoutLeadingSeparator(['node', 'cli', '-p', '--', '-x'])).toEqual(['node', 'cli', '-p', '--', '-x']);
    expect(withoutLeadingSeparator(['node', 'cli'])).toEqual(['node', 'cli']);
  });
});
