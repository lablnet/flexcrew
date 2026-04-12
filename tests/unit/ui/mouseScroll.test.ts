import { describe, it, expect, vi } from 'vitest';
import {
  parseMouseWheelDelta,
  enableMouseTracking,
  disableMouseTracking,
  enableBracketedPaste,
  disableBracketedPaste,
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

  it('ignores incomplete legacy sequences', () => {
    expect(parseMouseWheelDelta('\x1b[M\x00')).toBe(0);
  });

  it('ignores non-wheel SGR button codes', () => {
    expect(parseMouseWheelDelta('\x1b[<0;1;1M')).toBe(0);
    expect(parseMouseWheelDelta('\x1b[<3;1;1M')).toBe(0);
  });

  it('parses wheel events embedded in other stdin data', () => {
    const data = 'typing\x1b[<64;5;5Mmore keys\x1b[<65;6;6M';
    expect(parseMouseWheelDelta(data, 1)).toBe(0);
  });
});

describe('mouse tracking helpers', () => {
  it('writes enable/disable sequences to stdout', () => {
    const stdout = { write: vi.fn() } as unknown as NodeJS.WriteStream;
    enableMouseTracking(stdout);
    disableMouseTracking(stdout);
    expect(stdout.write).toHaveBeenCalledWith(ENABLE_MOUSE_TRACKING);
    expect(stdout.write).toHaveBeenCalledWith(DISABLE_MOUSE_TRACKING);
  });

  it('writes bracketed paste sequences to stdout', () => {
    const stdout = { write: vi.fn() } as unknown as NodeJS.WriteStream;
    enableBracketedPaste(stdout);
    disableBracketedPaste(stdout);
    expect(stdout.write).toHaveBeenCalledWith(ENABLE_BRACKETED_PASTE);
    expect(stdout.write).toHaveBeenCalledWith(DISABLE_BRACKETED_PASTE);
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