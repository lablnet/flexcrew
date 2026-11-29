/**
 * Grammar key names (see `grammar/keys.ts`) as the desktop helper names
 * them. A key the helper cannot post maps to null, so the executor refuses
 * the line instead of posting something else.
 */

import type { DesktopActRequest } from '../../../types/desktopControl.js';

type HelperModifier = NonNullable<DesktopActRequest['modifiers']>[number];

const MODIFIERS: Readonly<Record<string, HelperModifier>> = {
  cmd: 'Meta',
  rightcmd: 'Meta',
  shift: 'Shift',
  rightshift: 'Shift',
  option: 'Alt',
  rightoption: 'Alt',
  control: 'Control',
  rightcontrol: 'Control',
};

const NAMED: Readonly<Record<string, string>> = {
  return: 'Return',
  tab: 'Tab',
  space: 'Space',
  delete: 'Backspace',
  forwarddelete: 'Delete',
  escape: 'Escape',
  left: 'Left',
  right: 'Right',
  up: 'Up',
  down: 'Down',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i + 1}`, `F${i + 1}`])),
};

/** Single characters the helper has a key for (`+` has none: it is shift+=). */
const CHARACTERS = new Set('abcdefghijklmnopqrstuvwxyz0123456789-=[]\;\',./`');

/** The helper's modifier for a grammar modifier key, or null (fn has none). */
export function helperModifier(key: string): HelperModifier | null {
  return Object.hasOwn(MODIFIERS, key) ? MODIFIERS[key] : null;
}

/** The helper's name for a grammar key that is not a modifier, or null. */
export function helperKey(key: string): string | null {
  if (Object.hasOwn(NAMED, key)) return NAMED[key];
  return [...key].length === 1 && CHARACTERS.has(key) ? key : null;
}

/** A key combo (`['cmd', 'shift', 't']`) as one helper key press, or the reason it cannot be posted. */
export function helperCombo(keys: readonly string[], held: readonly string[] = []): { key: string; modifiers: HelperModifier[] } | { error: string } {
  const modifiers = new Set<HelperModifier>();
  let main: string | null = null;
  for (const key of [...held, ...keys]) {
    const modifier = helperModifier(key);
    if (modifier) {
      modifiers.add(modifier);
      continue;
    }
    if (main !== null) return { error: `only one key besides modifiers can be pressed at once: ${keys.join('+')}` };
    main = helperKey(key);
    if (main === null) return { error: `the key '${key}' cannot be pressed on this computer` };
  }
  if (main === null) return { error: `a modifier cannot be pressed alone: ${keys.join('+')}` };
  return { key: main, modifiers: [...modifiers] };
}
