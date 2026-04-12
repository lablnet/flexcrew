import { describe, it, expect } from 'vitest';
import {
  flattenBlocksToRows,
  stripMarkup,
  wrapLineToWidth,
} from '../../../src/ui/utils/terminalText.js';

describe('stripMarkup', () => {
  it('removes ink color tags', () => {
    expect(stripMarkup('[bold]hi[/bold] [red]there[/red]')).toBe('hi there');
  });

  it('leaves plain text unchanged', () => {
    expect(stripMarkup('no markup here')).toBe('no markup here');
  });
});

describe('wrapLineToWidth', () => {
  it('returns the original line when it fits', () => {
    expect(wrapLineToWidth('short', 20)).toEqual(['short']);
  });

  it('wraps long lines to terminal width', () => {
    const wrapped = wrapLineToWidth('hello world from agentbuild terminal', 10);
    expect(wrapped.length).toBeGreaterThan(1);
    expect(wrapped.join(' ')).toContain('hello world');
  });

  it('prefers breaking at spaces', () => {
    const wrapped = wrapLineToWidth('one two three four five', 8);
    expect(wrapped[0]).not.toContain('five');
    expect(wrapped.join(' ')).toBe('one two three four five');
  });

  it('returns original line for non-positive width', () => {
    expect(wrapLineToWidth('hello', 0)).toEqual(['hello']);
  });
});

describe('flattenBlocksToRows', () => {
  it('flattens blocks into wrapped rows', () => {
    const rows = flattenBlocksToRows(['line one\nline two is longer than ten'], 10);
    expect(rows.length).toBeGreaterThan(2);
  });

  it('handles multiple blocks', () => {
    const rows = flattenBlocksToRows(['block a', 'block b is wide enough to wrap'], 8);
    expect(rows.length).toBeGreaterThan(2);
    expect(rows.join(' ')).toContain('block a');
    expect(rows.join(' ')).toContain('block b');
  });
});