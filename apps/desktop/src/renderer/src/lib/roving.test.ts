import { describe, it, expect } from 'vitest';
import { nextRovingIndex } from './roving.js';

describe('nextRovingIndex', () => {
  it('moves forward and back with wrap-around', () => {
    expect(nextRovingIndex('ArrowRight', 0, 3)).toBe(1);
    expect(nextRovingIndex('ArrowDown', 2, 3)).toBe(0);
    expect(nextRovingIndex('ArrowLeft', 0, 3)).toBe(2);
    expect(nextRovingIndex('ArrowUp', 1, 3)).toBe(0);
  });
  it('jumps to the ends with Home and End', () => {
    expect(nextRovingIndex('Home', 2, 4)).toBe(0);
    expect(nextRovingIndex('End', 0, 4)).toBe(3);
  });
  it('starts from the first or last item when nothing is focused', () => {
    expect(nextRovingIndex('ArrowDown', -1, 3)).toBe(0);
    expect(nextRovingIndex('ArrowUp', -1, 3)).toBe(2);
  });
  it('ignores other keys and empty controls', () => {
    expect(nextRovingIndex('a', 0, 3)).toBeNull();
    expect(nextRovingIndex('ArrowRight', 0, 0)).toBeNull();
  });
});
