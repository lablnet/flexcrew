/**
 * How typed text behaves as keystrokes: which characters press Return, which
 * leave the field, and the line a terminal would run when Return goes down.
 */

/**
 * Characters that type as Return: line feed, carriage return, Enter (U+0003),
 * vertical tab, form feed, the file/group/record separators, next line, and
 * the Unicode line and paragraph separators.
 */
export const LINE_BREAKS: ReadonlySet<string> = new Set([
  '\n', '\r', '\x03', '\x0b', '\x0c', '\x1c', '\x1d', '\x1e', '\u0085', ' ', ' ',
]);

const CONTROL = /^\p{Cc}$/u;
const CONTROL_OR_FORMAT = /[\p{Cc}\p{Cf}]/u;

export function hasLineBreak(text: string): boolean {
  for (const ch of text) if (LINE_BREAKS.has(ch)) return true;
  return false;
}

/**
 * The key a typed character goes down as, for chords under held keys:
 * a line break is Return, space and tab are themselves, letters lowercase.
 */
export function typedKey(ch: string): string {
  if (LINE_BREAKS.has(ch)) return 'return';
  if (ch === ' ') return 'space';
  if (ch === '\t') return 'tab';
  return ch.toLowerCase();
}

/**
 * Where typed text can first move focus out of the field, or -1: Tab,
 * backtab, Escape and every other control character but a line break (a line
 * break presses the focused element; that is checked apart). Index in code points.
 */
export function leavesFieldAt(text: string): number {
  const chars = Array.from(text);
  return chars.findIndex((ch) => !LINE_BREAKS.has(ch) && CONTROL.test(ch));
}

/** Tab (or another focus mover) and then a space or line break: it presses whatever took focus. */
export function tabThenPress(text: string): boolean {
  const at = leavesFieldAt(text);
  if (at < 0) return false;
  const rest = Array.from(text).slice(at).join('');
  return rest.includes(' ') || hasLineBreak(rest);
}

/** One line of plain text: no line break, control or format character (zero-width, bidi). */
export function plainLine(text: string): boolean {
  return !hasLineBreak(text) && !CONTROL_OR_FORMAT.test(text);
}

/**
 * The text after its last line break that ends a line, or null when no line
 * ends in it. A backslash before the break continues the line.
 */
export function lineAfter(text: string): string | null {
  const chars = Array.from(text);
  for (let i = chars.length - 1; i >= 0; i--) {
    if (LINE_BREAKS.has(chars[i]) && !(i > 0 && chars[i - 1] === '\\')) return chars.slice(i + 1).join('');
  }
  return null;
}
