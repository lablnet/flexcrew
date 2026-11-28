/**
 * Key names accepted by the Flex Pilot grammar (`press`, `hold`, `release`).
 *
 * Canonical names follow the reference grammar so lines written for a
 * reference-compatible planner mean the same thing here. Virtual key codes are
 * the native helper's business, not the grammar's.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';

const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('');
const DIGITS = '0123456789'.split('');
const PUNCTUATION = ['=', '+', '-', ']', '[', "'", ';', '\\', ',', '/', '.', '`'];
const NAMED = [
  'return', 'tab', 'space', 'delete', 'escape', 'forwarddelete', 'home', 'end', 'pageup', 'pagedown',
  'left', 'right', 'down', 'up', 'help', 'capslock',
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
  'volumeup', 'volumedown', 'mute',
];

/** Modifier keys; `hold` of one of these is a modifier hold. */
export const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  'cmd', 'shift', 'option', 'control', 'fn', 'rightcmd', 'rightshift', 'rightoption', 'rightcontrol',
]);

const KEYS: ReadonlySet<string> = new Set([...LETTERS, ...DIGITS, ...PUNCTUATION, ...NAMED, ...MODIFIER_KEYS]);

const ALIASES: Readonly<Record<string, string>> = {
  command: 'cmd', meta: 'cmd', super: 'cmd', win: 'cmd', '⌘': 'cmd',
  rightwin: 'rightcmd', rightalt: 'rightoption', rightctrl: 'rightcontrol',
  alt: 'option', opt: 'option', '⌥': 'option',
  ctrl: 'control', ctl: 'control', '⌃': 'control',
  '⇧': 'shift',
  enter: 'return', ret: 'return', '↩': 'return',
  esc: 'escape',
  backspace: 'delete', bksp: 'delete', del: 'forwarddelete',
  pgup: 'pageup', pgdn: 'pagedown', page_up: 'pageup', page_down: 'pagedown',
  arrowleft: 'left', arrowright: 'right', arrowup: 'up', arrowdown: 'down',
  spacebar: 'space',
  minus: '-', equal: '=', equals: '=', comma: ',', period: '.', slash: '/', backslash: '\\',
  semicolon: ';', quote: "'", backtick: '`', grave: '`', plus: '+',
};

/**
 * Canonical key name, or null when unknown.
 *
 * `platform` is the platform of the machine the keys are posted to: on Windows
 * the key labelled Delete is forward delete (Backspace stays `delete`).
 */
export function normalizeKey(name: string, platform?: DesktopPlatform): string | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  if ([...key].length === 1 && KEYS.has(key)) return key;
  if (platform === 'win32' && key === 'delete') return 'forwarddelete';
  const canonical = Object.prototype.hasOwnProperty.call(ALIASES, key) ? ALIASES[key] : key;
  return KEYS.has(canonical) ? canonical : null;
}

/** `cmd+shift+t` -> `['cmd', 'shift', 't']`; null if any key is unknown. */
export function parseCombo(combo: string, platform?: DesktopPlatform): string[] | null {
  const text = combo.trim();
  if (text === '+') return null;
  let parts = text.replace(/ /g, '').split('+');
  // `cmd++` is cmd and the plus key.
  if (parts.length > 0 && parts[parts.length - 1] === '' && text.endsWith('++')) {
    parts = [...parts.slice(0, -2), '+'];
  }
  const keys: string[] = [];
  for (const part of parts) {
    if (!part) return null;
    const key = normalizeKey(part, platform);
    if (key === null) return null;
    keys.push(key);
  }
  return keys.length > 0 ? keys : null;
}
