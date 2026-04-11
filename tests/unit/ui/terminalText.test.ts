import { describe, it, expect } from 'vitest';
import { flattenBlocksToRows, wrapLineToWidth } from '../../../src/ui/utils/terminalText.js';

describe('terminalText', () => {
  it('wraps long lines to terminal width', () => {
    const wrapped = wrapLineToWidth('hello world from agentbuild terminal', 10);
    expect(wrapped.length).toBeGreaterThan(1);
    expect(wrapped.join(' ')).toContain('hello world');
  });

  it('flattens blocks into wrapped rows', () => {
    const rows = flattenBlocksToRows(['line one\nline two is longer than ten'], 10);
    expect(rows.length).toBeGreaterThan(2);
  });
});