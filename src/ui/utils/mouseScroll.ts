/**
 * Mouse tracking for wheel scroll only.
 * We intentionally avoid mode 1000 (button press reporting) so users can
 * Shift+drag (or normal drag in many terminals) to select/copy history text.
 * Wheel events still arrive as SGR sequences when the terminal supports it.
 */
export const ENABLE_MOUSE_TRACKING = '\x1b[?1000h\x1b[?1006h';

/** Disable mouse reporting. */
export const DISABLE_MOUSE_TRACKING = '\x1b[?1006l\x1b[?1000l';

const SGR_MOUSE_RE = /^(?:\x1b)?\[<(\d+);(\d+);(\d+)([mM])$/;

/**
 * Parse terminal mouse-wheel events.
 * Supports SGR mode (`ESC [<64;x;yM`) and legacy `ESC [M` encoding.
 */
export function parseMouseWheelDelta(data: string, linesPerTick: number = 3): number {
  let totalDelta = 0;
  
  // SGR mode regex (global match)
  const sgrRegex = /\x1b\[<(\d+);(?:\d+);(?:\d+)([mM])/g;
  let match;
  while ((match = sgrRegex.exec(data)) !== null) {
    const button = Number(match[1]);
    if (button === 64 || button === 96) {
      totalDelta += linesPerTick;
    } else if (button === 65 || button === 97) {
      totalDelta -= linesPerTick;
    }
  }
  
  // Legacy mode check (can be multiple legacy sequences)
  let index = 0;
  while ((index = data.indexOf('\x1b[M', index)) !== -1) {
    if (index + 6 <= data.length) {
      const button = data.charCodeAt(index + 3) - 32;
      if (button === 4) {
        totalDelta += linesPerTick;
      } else if (button === 5) {
        totalDelta -= linesPerTick;
      }
    }
    index += 6;
  }
  
  return totalDelta;
}

export function enableMouseTracking(stdout: NodeJS.WriteStream): void {
  stdout.write(ENABLE_MOUSE_TRACKING);
}

export function disableMouseTracking(stdout: NodeJS.WriteStream): void {
  stdout.write(DISABLE_MOUSE_TRACKING);
}

/** Bracketed paste mode — pasted text arrives as one string, not key-by-key. */
export const ENABLE_BRACKETED_PASTE = '\x1b[?2004h';
export const DISABLE_BRACKETED_PASTE = '\x1b[?2004l';

export function enableBracketedPaste(stdout: NodeJS.WriteStream): void {
  stdout.write(ENABLE_BRACKETED_PASTE);
}

export function disableBracketedPaste(stdout: NodeJS.WriteStream): void {
  stdout.write(DISABLE_BRACKETED_PASTE);
}