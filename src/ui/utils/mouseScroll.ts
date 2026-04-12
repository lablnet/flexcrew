/**
 * Mouse tracking for wheel scroll only.
 * We intentionally avoid mode 1000 (button press reporting) so users can
 * Shift+drag (or normal drag in many terminals) to select/copy history text.
 * Wheel events still arrive as SGR sequences when the terminal supports it.
 */
export const ENABLE_MOUSE_TRACKING = '\x1b[?1000h\x1b[?1006h';

/** Disable mouse reporting. */
export const DISABLE_MOUSE_TRACKING = '\x1b[?1006l\x1b[?1000l';

const SGR_MOUSE_RE = /^\x1b\[<(\d+);(\d+);(\d+)([mM])$/;

/**
 * Parse terminal mouse-wheel events.
 * Supports SGR mode (`ESC [<64;x;yM`) and legacy `ESC [M` encoding.
 */
export function parseMouseWheelDirection(data: string): 'up' | 'down' | null {
  const sgr = data.match(SGR_MOUSE_RE);
  if (sgr) {
    const button = Number(sgr[1]);
    // Ignore clicks/drags — only wheel (64/65, 96/97 hi-res).
    if (button === 64 || button === 96) return 'up';
    if (button === 65 || button === 97) return 'down';
    return null;
  }

  // Legacy: ESC [ M followed by 3 bytes (button+32, x+32, y+32)
  if (data.length === 6 && data.startsWith('\x1b[M')) {
    const button = data.charCodeAt(3) - 32;
    if (button === 4) return 'up';
    if (button === 5) return 'down';
  }

  return null;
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