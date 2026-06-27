/**
 * Pure keyboard shortcut parsing & matching for Push-to-Talk dictation (e.g. Alt+Space / Option+Space).
 */

export interface PushToTalkCombo {
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  code: string;
}

const KEY_TO_CODE: Record<string, string> = {
  space: 'Space',
  spacebar: 'Space',
  ' ': 'Space',
  enter: 'Enter',
  tab: 'Tab',
  backquote: 'Backquote',
  '`': 'Backquote',
};

/** Parse a human shortcut string like `"Alt+Space"` or `"Ctrl+Shift+Space"` into a normalized combo. */
export function parsePushToTalkCombo(shortcut: string): PushToTalkCombo | null {
  const parts = shortcut
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  let alt = false;
  let ctrl = false;
  let meta = false;
  let shift = false;
  let code = '';

  for (const raw of parts) {
    const lower = raw.toLowerCase();
    if (lower === 'alt' || lower === 'option') alt = true;
    else if (lower === 'ctrl' || lower === 'control') ctrl = true;
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command') meta = true;
    else if (lower === 'shift') shift = true;
    else if (KEY_TO_CODE[lower]) code = KEY_TO_CODE[lower]!;
    else if (/^[a-z]$/i.test(raw)) code = `Key${raw.toUpperCase()}`;
    else if (/^[0-9]$/.test(raw)) code = `Digit${raw}`;
    else code = raw;
  }

  // Require at least one modifier so Push-to-Talk never hijacks normal typing.
  if (!code || (!alt && !ctrl && !meta)) return null;
  return { alt, ctrl, meta, shift, code };
}

export interface KeyEventLike {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
}

export function matchesPushToTalkDown(event: KeyEventLike, combo: PushToTalkCombo): boolean {
  if (event.repeat) return false;
  return (
    event.code === combo.code &&
    event.altKey === combo.alt &&
    event.ctrlKey === combo.ctrl &&
    event.metaKey === combo.meta &&
    event.shiftKey === combo.shift
  );
}

export function matchesPushToTalkUp(event: KeyEventLike, combo: PushToTalkCombo): boolean {
  if (event.code === combo.code) return true;
  if (combo.alt && (event.code === 'AltLeft' || event.code === 'AltRight')) return true;
  if (combo.ctrl && (event.code === 'ControlLeft' || event.code === 'ControlRight')) return true;
  if (combo.meta && (event.code === 'MetaLeft' || event.code === 'MetaRight')) return true;
  return false;
}
