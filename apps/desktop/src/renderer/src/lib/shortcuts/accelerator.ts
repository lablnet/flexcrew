/**
 * Pure helpers for recording and displaying Electron accelerator strings (e.g. `Alt+Space`,
 * `CommandOrControl+Shift+Space`) so Settings can offer "press the keys you want" instead of
 * asking people to type accelerator syntax.
 */

/** Minimal keyboard event shape used by the recorder (keeps these helpers DOM-free for tests). */
export interface AcceleratorKeyEvent {
  code: string;
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
}

/** Outcome of feeding one keydown into the recorder. */
export type AcceleratorCapture =
  | { kind: 'pending' }
  | { kind: 'cancel' }
  | { kind: 'invalid'; reason: string }
  | { kind: 'accelerator'; value: string };

const MODIFIER_CODES = new Set([
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight',
]);

/**
 * Map a physical key (`KeyboardEvent.code`) to an accelerator key token that both the settings
 * schema and the Push-to-Talk parser understand. Unsupported keys return `null`.
 */
function keyTokenFromCode(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit[0-9]$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
  if (code === 'Space') return 'Space';
  if (code === 'Enter') return 'Enter';
  if (code === 'Tab') return 'Tab';
  if (code === 'Backquote') return '`';
  return null;
}

/**
 * Turn a keydown into an accelerator. Escape cancels; a bare modifier keeps waiting; a key without
 * a modifier is rejected when `requireModifier` is set (Push-to-Talk must never hijack typing).
 */
export function captureAccelerator(
  event: AcceleratorKeyEvent,
  options: { isMac: boolean; requireModifier: boolean }
): AcceleratorCapture {
  if (event.code === 'Escape') return { kind: 'cancel' };
  if (MODIFIER_CODES.has(event.code)) return { kind: 'pending' };

  const key = keyTokenFromCode(event.code);
  if (!key) return { kind: 'invalid', reason: 'That key can’t be used. Try a letter, number, Space or an F-key.' };

  const modifiers: string[] = [];
  if (event.metaKey) modifiers.push(options.isMac ? 'Command' : 'Super');
  if (event.ctrlKey) modifiers.push('Control');
  if (event.altKey) modifiers.push('Alt');
  if (event.shiftKey) modifiers.push('Shift');

  const hasRealModifier = event.metaKey || event.ctrlKey || event.altKey;
  if (options.requireModifier && !hasRealModifier) {
    return {
      kind: 'invalid',
      reason: options.isMac
        ? 'Hold ⌥ Option, ⌃ Control or ⌘ Command together with another key.'
        : 'Hold Alt or Ctrl together with another key.',
    };
  }
  return { kind: 'accelerator', value: [...modifiers, key].join('+') };
}

const MAC_SYMBOLS: Record<string, string> = {
  command: '⌘', cmd: '⌘', commandorcontrol: '⌘', cmdorctrl: '⌘', meta: '⌘', super: '⌘',
  control: '⌃', ctrl: '⌃', alt: '⌥', option: '⌥', altgr: '⌥', shift: '⇧',
};

const PC_NAMES: Record<string, string> = {
  command: 'Win', cmd: 'Win', meta: 'Win', super: 'Win', commandorcontrol: 'Ctrl', cmdorctrl: 'Ctrl',
  control: 'Ctrl', ctrl: 'Ctrl', alt: 'Alt', option: 'Alt', altgr: 'AltGr', shift: 'Shift',
};

/** Split an accelerator into friendly key-cap labels, e.g. `Alt+Space` → `['⌥', 'Space']` on macOS. */
export function acceleratorKeyCaps(accelerator: string, isMac: boolean): string[] {
  if (!accelerator.trim()) return [];
  return accelerator.split('+').map((part) => {
    const lower = part.trim().toLowerCase();
    const named = isMac ? MAC_SYMBOLS[lower] : PC_NAMES[lower];
    if (named) return named;
    return part.length === 1 ? part.toUpperCase() : part;
  });
}

/** Best-effort macOS detection for the renderer (navigator is the only signal available here). */
export function isMacPlatform(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');
}
