/**
 * Text helpers shared by the Flex Pilot grammars (planner lines, instant
 * commands, drawings). Pure and dependency-free.
 */

const ESCAPES: Readonly<Record<string, string>> = { n: '\n', t: '\t', '"': '"', "'": "'", '\\': '\\' };
const SMART_QUOTES: Readonly<Record<string, string>> = { '“': '"', '”': '"', '„': '"', '‘': "'", '’': "'" };

/** Double-quoted, with the escapes `unquote` reads back. */
export function quote(text: string): string {
  const escaped = text
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return `"${escaped}"`;
}

/** True when `text` is one string wrapped in matching single or double quotes. */
export function isQuoted(text: string): boolean {
  return text.length >= 2 && (text[0] === '"' || text[0] === "'") && text[text.length - 1] === text[0];
}

/**
 * Remove one pair of surrounding quotes and read `\n`, `\t`, `\"`, `\'` and
 * `\\`. Any other escape is kept as written. Unquoted text is only trimmed.
 */
export function unquote(text: string): string {
  const s = text.trim();
  if (!isQuoted(s)) return s;
  const body = s.slice(1, -1);
  let out = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === '\\' && i + 1 < body.length) {
      const next = body[i + 1];
      out += Object.prototype.hasOwnProperty.call(ESCAPES, next) ? ESCAPES[next] : `\\${next}`;
      i++;
      continue;
    }
    out += ch;
  }
  return out;
}

/** True when `text` opens a quote that never closes (a cut-off line). */
export function hasUnterminatedQuote(text: string): boolean {
  const s = text.trim();
  if (!s || (s[0] !== '"' && s[0] !== "'")) return false;
  for (let i = 1; i < s.length; i++) {
    if (s[i] === '\\') {
      i++;
      continue;
    }
    if (s[i] === s[0]) return false;
  }
  return true;
}

/** Curly quotes to straight ones, as models often write them. */
export function straightenQuotes(text: string): string {
  return text.replace(/[“”„‘’]/g, (ch) => SMART_QUOTES[ch]);
}

const NON_PRINTABLE = /[\p{C}\p{Z}]/u;

/**
 * Printable in the reference grammar's sense: no control, format, private-use
 * or unassigned characters and no separators except the ASCII space.
 */
export function isPrintable(text: string): boolean {
  for (const ch of text) {
    if (ch !== ' ' && NON_PRINTABLE.test(ch)) return false;
  }
  return true;
}

/** Collapse runs of whitespace to single spaces and trim. */
export function collapseSpaces(text: string): string {
  return text.split(/\s+/u).filter(Boolean).join(' ');
}

/**
 * Round half to even, as the reference does, so `2.5` is `2` and `3.5` is `4`.
 * Coordinates written with a fraction land on the same pixel in both.
 */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value);
  const diff = value - floor;
  if (diff > 0.5) return floor + 1;
  if (diff < 0.5) return floor;
  return floor % 2 === 0 ? floor : floor + 1;
}

/** True when the first character is an upper-case letter (prose, not a command). */
export function startsUpperCase(word: string): boolean {
  const first = word[0] ?? '';
  return first !== first.toLowerCase() && first === first.toUpperCase();
}

/** Length in code points, as the reference counts characters (an emoji is one). */
export function charCount(text: string): number {
  return Array.from(text).length;
}

/**
 * Full case folding, close to Python's `str.casefold`: Paßwort -> passwort,
 * final ς -> σ. Each code point is folded alone, so no context rule applies.
 * Dotless ı stays itself, as in Unicode case folding.
 */
export function caseFold(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ch === 'ı') {
      out += ch;
      continue;
    }
    const upper = ch.toUpperCase();
    out += upper === ch ? ch.toLowerCase() : upper.toLowerCase();
  }
  return out;
}
