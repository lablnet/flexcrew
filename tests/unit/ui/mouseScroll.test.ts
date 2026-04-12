import { describe, it, expect } from 'vitest';
import {
  parseMouseWheelDelta,
  ENABLE_MOUSE_TRACKING,
  DISABLE_MOUSE_TRACKING,
  ENABLE_BRACKETED_PASTE,
  DISABLE_BRACKETED_PASTE,
} from '../../../src/ui/utils/mouseScroll.js';

describe('parseMouseWheelDelta', () => {
  it('parses SGR wheel up and down', () => {
    expect(parseMouseWheelDelta('\x1b[<64;12;8M')).toBe(3);
    expect(parseMouseWheelDelta('\x1b[<65;12;8M')).toBe(-3);
  });

  it('parses SGR shift-wheel up and down', () => {
    expect(parseMouseWheelDelta('\x1b[<96;12;8M')).toBe(3);
    expect(parseMouseWheelDelta('\x1b[<97;12;8M')).toBe(-3);
  });

  it('parses legacy xterm wheel encoding', () => {
    const up = '\x1b[M' + String.fromCharCode(32 + 4, 32 + 10, 32 + 10);
    const down = '\x1b[M' + String.fromCharCode(32 + 5, 32 + 10, 32 + 10);
    expect(parseMouseWheelDelta(up)).toBe(3);
    expect(parseMouseWheelDelta(down)).toBe(-3);
  });

  it('ignores non-wheel input', () => {
    expect(parseMouseWheelDelta('hello')).toBe(0);
    expect(parseMouseWheelDelta('\x1b[A')).toBe(0);
    expect(parseMouseWheelDelta('')).toBe(0);
  });

  it('accumulates multiple wheel events in one buffer', () => {
    const data = '\x1b[<64;1;1M\x1b[<64;2;2M\x1b[<65;3;3M';
    expect(parseMouseWheelDelta(data)).toBe(3);
  });

  it('respects linesPerTick', () => {
    expect(parseMouseWheelDelta('\x1b[<64;12;8M', 5)).toBe(5);
    expect(parseMouseWheelDelta('\x1b[<65;12;8M', 1)).toBe(-1);
  });

  it('handles mixed SGR and legacy sequences', () => {
    const legacyUp = '\x1b[M' + String.fromCharCode(32 + 4, 32 + 1, 32 + 1);
    const data = legacyUp + '\x1b[<65;12;8M';
    expect(parseMouseWheelDelta(data, 2)).toBe(0);
  });
});

describe('mouse tracking constants', () => {
  it('enables SGR mouse tracking without button-press mode', () => {
    expect(ENABLE_MOUSE_TRACKING).toBe('\x1b[?1000h\x1b[?1006h');
    expect(DISABLE_MOUSE_TRACKING).toBe('\x1b[?1006l\x1b[?1000l');
  });

  it('defines bracketed paste mode sequences', () => {
    expect(ENABLE_BRACKETED_PASTE).toBe('\x1b[?2004h');
    expect(DISABLE_BRACKETED_PASTE).toBe('\x1b[?2004l');
  });
});