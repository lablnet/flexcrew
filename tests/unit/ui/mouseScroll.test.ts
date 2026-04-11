import { describe, it, expect } from 'vitest';
import { parseMouseWheelDirection } from '../../../src/ui/utils/mouseScroll.js';

describe('mouseScroll', () => {
  it('parses SGR wheel up and down', () => {
    expect(parseMouseWheelDirection('\x1b[<64;12;8M')).toBe('up');
    expect(parseMouseWheelDirection('\x1b[<65;12;8M')).toBe('down');
  });

  it('parses legacy xterm wheel encoding', () => {
    const up = '\x1b[M' + String.fromCharCode(32 + 4, 32 + 10, 32 + 10);
    const down = '\x1b[M' + String.fromCharCode(32 + 5, 32 + 10, 32 + 10);
    expect(parseMouseWheelDirection(up)).toBe('up');
    expect(parseMouseWheelDirection(down)).toBe('down');
  });

  it('ignores non-wheel input', () => {
    expect(parseMouseWheelDirection('hello')).toBeNull();
    expect(parseMouseWheelDirection('\x1b[A')).toBeNull();
  });
});